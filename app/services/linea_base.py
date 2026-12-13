"""Comparación del chatbot con Gemini sin recuperación aumentada (HU15).

Aplica las preguntas de categoría A del banco a los dos sistemas en las mismas condiciones: el
mismo modelo y los mismos parámetros de generación. La única diferencia es la recuperación:

- **Chatbot:** el flujo completo (recuperación, System Prompt y filtro de similitud).
- **Gemini sin RAG:** la pregunta tal cual, sin fragmentos ni System Prompt.

El reporte pone las dos respuestas lado a lado junto a la respuesta esperada. La clasificación
(correcta, sustentada en el corpus) la hace el asesor a mano en el JSON; ``resumir`` calcula los
porcentajes a partir de ella.
"""

import json
import logging
import time
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

from google import genai
from google.genai import errors, types

from app.core.config import Settings
from app.rag import prompts
from app.rag.models import crear_config_generacion
from app.services.chat import ChatService, CuotaAgotadaError, ServicioNoDisponibleError
from app.services.evaluation import Banco

logger = logging.getLogger(__name__)

SISTEMAS = ("chatbot", "gemini")
NOMBRE_SISTEMA = {"chatbot": "Chatbot (con recuperación)", "gemini": "Gemini sin recuperación"}


@dataclass
class RespuestaSistema:
    respuesta: str
    ms: int
    tipo: str | None = None  # solo el chatbot clasifica su respuesta
    fuentes: list[dict] = field(default_factory=list)
    error: str | None = None
    truncada: bool = False  # el modelo llegó al límite de tokens de salida


@dataclass
class ResultadoLineaBase:
    id: str
    pregunta: str
    respuesta_esperada: str
    chatbot: RespuestaSistema
    gemini: RespuestaSistema
    # Las llena el asesor: True / False. null = sin clasificar
    clasificacion: dict[str, dict[str, bool | None]] = field(
        default_factory=lambda: {s: {"correcta": None, "sustentada": None} for s in SISTEMAS}
    )


@dataclass
class ReporteLineaBase:
    fecha: str
    configuracion: dict
    resultados: list[ResultadoLineaBase] = field(default_factory=list)


Generador = Callable[[str], tuple[str, bool]]
"""Recibe la pregunta y devuelve (texto, truncada)."""

REINTENTOS_CUOTA = 2


def crear_generador_sin_rag(settings: Settings) -> Generador:
    """Gemini con los mismos parámetros de generación que el chatbot, pero solo con la pregunta.

    Se llama al SDK de Google directamente: sin System Prompt ni fragmentos el modelo suele
    escribir más de lo permitido y LlamaIndex descarta esa respuesta; aquí se conserva el texto y se
    marca como truncada.
    """
    cliente = genai.Client(
        api_key=settings.exigir_clave_google(),
        http_options=types.HttpOptions(timeout=settings.llm_timeout_seconds * 1000),
    )
    config = crear_config_generacion(settings)

    def generar(pregunta: str) -> tuple[str, bool]:
        r = cliente.models.generate_content(
            model=settings.gemini_llm_model, contents=pregunta, config=config
        )
        truncada = any(c.finish_reason == types.FinishReason.MAX_TOKENS for c in r.candidates or [])
        return (r.text or "").strip(), truncada

    return generar


def _es_cuota(exc: Exception) -> bool:
    return isinstance(exc, CuotaAgotadaError) or (
        isinstance(exc, errors.APIError) and exc.code == 429
    )


def _con_reintento_por_cuota(
    accion: Callable[[], RespuestaSistema], espera: float
) -> RespuestaSistema:
    """La cuota gratuita de Gemini se mide por minuto: ante un 429 se espera y se reintenta."""
    for intento in range(REINTENTOS_CUOTA + 1):
        try:
            return accion()
        except Exception as exc:
            if _es_cuota(exc) and intento < REINTENTOS_CUOTA:
                logger.warning("Cuota agotada; se espera %s s para reintentar", espera)
                time.sleep(espera)
                continue
            raise
    raise AssertionError("inalcanzable")


def _responder_chatbot(servicio: ChatService, pregunta: str, espera: float) -> RespuestaSistema:
    def accion() -> RespuestaSistema:
        r = servicio.responder(pregunta)
        return RespuestaSistema(
            respuesta=r.respuesta, ms=r.ms, tipo=r.tipo, fuentes=[asdict(f) for f in r.fuentes]
        )

    try:
        return _con_reintento_por_cuota(accion, espera)
    except ServicioNoDisponibleError as exc:
        return RespuestaSistema(respuesta="", ms=0, error=str(exc)[:300])


def _responder_gemini(generar: Generador, pregunta: str, espera: float) -> RespuestaSistema:
    inicio = time.perf_counter()

    def accion() -> RespuestaSistema:
        texto, truncada = generar(pregunta)
        return RespuestaSistema(
            respuesta=texto, ms=round((time.perf_counter() - inicio) * 1000), truncada=truncada
        )

    try:
        return _con_reintento_por_cuota(accion, espera)
    except Exception as exc:
        return RespuestaSistema(
            respuesta="",
            ms=round((time.perf_counter() - inicio) * 1000),
            error=f"{type(exc).__name__}: {str(exc)[:300]}",
        )


def comparar(
    banco: Banco,
    servicio: ChatService,
    generar: Generador,
    settings: Settings,
    categoria: str = "A",
    pausa: float = 0.0,
    espera_cuota: float = 65.0,
    progreso: Callable[[int, int, str], None] | None = None,
) -> ReporteLineaBase:
    preguntas = [p for p in banco.preguntas if p.categoria == categoria]
    resultados: list[ResultadoLineaBase] = []
    for n, p in enumerate(preguntas, start=1):
        if progreso:
            progreso(n, len(preguntas), p.id)
        resultados.append(
            ResultadoLineaBase(
                id=p.id,
                pregunta=p.pregunta,
                respuesta_esperada=p.respuesta_esperada,
                chatbot=_responder_chatbot(servicio, p.pregunta, espera_cuota),
                gemini=_responder_gemini(generar, p.pregunta, espera_cuota),
            )
        )
        if pausa and n < len(preguntas):
            time.sleep(pausa)
    configuracion = {
        "categoria": categoria,
        "preguntas": len(preguntas),
        "modelo_llm": settings.gemini_llm_model,
        "version_prompt_chatbot": prompts.VERSION_PROMPT,
        "top_k": settings.top_k,
        "similarity_threshold": settings.similarity_threshold,
        "temperatura": settings.llm_temperature,
        "thinking_level": settings.llm_thinking_level,
        "max_output_tokens": settings.llm_max_output_tokens,
        "condiciones": "Mismo modelo y parámetros de generación. Gemini recibe solo la pregunta "
        "(sin fragmentos ni System Prompt).",
    }
    return ReporteLineaBase(
        fecha=datetime.now().isoformat(timespec="seconds"),
        configuracion=configuracion,
        resultados=resultados,
    )


def _casilla(valor: bool | None) -> str:
    return "[ ]" if valor is None else ("[x] sí" if valor else "[x] no")


def reporte_markdown(rep: ReporteLineaBase) -> str:
    c = rep.configuracion
    lineas = [
        "# Chatbot frente a Gemini sin recuperación (HU15)",
        "",
        f"- **Fecha:** {rep.fecha}",
        f"- **Preguntas:** {c['preguntas']} (categoría {c['categoria']} del banco)",
        f"- **Modelo:** {c['modelo_llm']} (thinking: {c['thinking_level']}, temperatura: "
        f"{c['temperatura'] if c['temperatura'] is not None else 'por defecto'}, "
        f"máx. tokens de salida: {c['max_output_tokens']})",
        f"- **Chatbot:** System Prompt v{c['version_prompt_chatbot']}, top_k {c['top_k']}, "
        f"umbral {c['similarity_threshold']}",
        f"- **Condiciones:** {c['condiciones']}",
        "",
        "Clasificación: se hace a mano en el archivo `.json` del reporte (`clasificacion`, con "
        "`true` o `false` en `correcta` y `sustentada`). Después, `python -m app.cli "
        "linea-base-resumen <reporte.json>` calcula los porcentajes.",
        "",
    ]
    for r in rep.resultados:
        lineas += [
            f"## {r.id} — {r.pregunta}",
            "",
            f"**Respuesta esperada:** {r.respuesta_esperada}",
            "",
        ]
        for sistema in SISTEMAS:
            resp: RespuestaSistema = getattr(r, sistema)
            lineas.append(f"### {NOMBRE_SISTEMA[sistema]} ({resp.ms} ms)")
            lineas.append("")
            lineas.append(resp.respuesta or f"*Sin respuesta: {resp.error}*")
            if resp.truncada:
                lineas += ["", "*(Respuesta cortada por el límite de tokens de salida.)*"]
            lineas.append("")
            if resp.fuentes:
                lineas.append(
                    "Fuentes: "
                    + "; ".join(
                        f"{f['documento']} p. {f['pagina']} ({f['puntaje']})" for f in resp.fuentes
                    )
                )
                lineas.append("")
            cl = r.clasificacion[sistema]
            lineas.append(
                f"Correcta: {_casilla(cl['correcta'])} · Sustentada en el corpus: "
                f"{_casilla(cl['sustentada'])}"
            )
            lineas.append("")
    return "\n".join(lineas)


def guardar_reporte(rep: ReporteLineaBase, directorio: Path) -> tuple[Path, Path]:
    directorio.mkdir(parents=True, exist_ok=True)
    base = f"linea_base_{rep.fecha.replace(':', '').replace('-', '')}"
    ruta_json, ruta_md = directorio / f"{base}.json", directorio / f"{base}.md"
    ruta_json.write_text(
        json.dumps(asdict(rep), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    ruta_md.write_text(reporte_markdown(rep), encoding="utf-8")
    logger.info("Reporte guardado", extra={"json": str(ruta_json), "markdown": str(ruta_md)})
    return ruta_json, ruta_md


def resumir(reporte: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Porcentajes por sistema a partir de la clasificación del asesor (``reporte`` es el JSON).

    Cada porcentaje se calcula sobre las respuestas ya clasificadas en ese criterio; ``pendientes``
    cuenta las que faltan. «No sustentadas» es el complemento de «sustentadas».
    """
    resultados = reporte["resultados"]
    resumen: dict[str, dict[str, Any]] = {}
    for sistema in SISTEMAS:
        fila: dict[str, Any] = {}
        for criterio in ("correcta", "sustentada"):
            valores = [r["clasificacion"][sistema][criterio] for r in resultados]
            hechas = [v for v in valores if v is not None]
            fila[criterio] = {
                "si": sum(hechas),
                "clasificadas": len(hechas),
                "pendientes": len(valores) - len(hechas),
                "porcentaje": round(100 * sum(hechas) / len(hechas), 1) if hechas else None,
            }
        sus = fila["sustentada"]
        sus["porcentaje_no_sustentadas"] = (
            None if sus["porcentaje"] is None else round(100 - sus["porcentaje"], 1)
        )
        resumen[sistema] = fila
    return resumen


def resumen_markdown(resumen: dict[str, dict[str, Any]], total: int) -> str:
    def pct(valor: float | None) -> str:
        return "sin clasificar" if valor is None else f"{valor:.1f} %".replace(".", ",")

    lineas = [
        "# Resumen de la comparación (HU15)",
        "",
        f"Preguntas: {total}.",
        "",
        "| Sistema | Correctas | Sustentadas en el corpus | No sustentadas | Pendientes |",
        "|---|---|---|---|---|",
    ]
    for sistema in SISTEMAS:
        f = resumen[sistema]
        pendientes = max(f["correcta"]["pendientes"], f["sustentada"]["pendientes"])
        lineas.append(
            f"| {NOMBRE_SISTEMA[sistema]} | {pct(f['correcta']['porcentaje'])} | "
            f"{pct(f['sustentada']['porcentaje'])} | "
            f"{pct(f['sustentada']['porcentaje_no_sustentadas'])} | {pendientes} |"
        )
    return "\n".join(lineas) + "\n"
