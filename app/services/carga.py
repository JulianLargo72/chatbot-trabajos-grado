"""Prueba de carga contra el backend desplegado (HU17).

Envía ``concurrencia`` consultas a la vez a ``POST /api/chat`` y mide cuántas responden sin error
y cuánto tarda cada una. Antes de medir despierta el servicio (``GET /health``): el arranque en
frío de Render no es parte de lo que se evalúa y se reporta aparte.
"""

import asyncio
import json
import logging
import statistics
import time
from dataclasses import asdict, dataclass, field
from datetime import datetime
from pathlib import Path

import httpx

logger = logging.getLogger(__name__)

TIMEOUT_S = 120.0


@dataclass
class ResultadoConsulta:
    id: str
    pregunta: str
    estado: int | None  # código HTTP; None si no hubo respuesta
    tipo: str | None
    ms: int
    error: str | None = None

    @property
    def ok(self) -> bool:
        return self.estado == 200


@dataclass
class ReporteCarga:
    fecha: str
    url: str
    concurrencia: int
    calentamiento_s: float
    total_s: float
    resumen: dict
    resultados: list[ResultadoConsulta] = field(default_factory=list)


async def _consultar(
    cliente: httpx.AsyncClient, url: str, id_: str, pregunta: str, salida: asyncio.Event
) -> ResultadoConsulta:
    await salida.wait()  # todas arrancan juntas
    inicio = time.perf_counter()
    try:
        r = await cliente.post(f"{url}/api/chat", json={"pregunta": pregunta})
        ms = round((time.perf_counter() - inicio) * 1000)
        if r.status_code != 200:
            return ResultadoConsulta(
                id_, pregunta, r.status_code, None, ms, f"HTTP {r.status_code}"
            )
        return ResultadoConsulta(id_, pregunta, 200, r.json().get("tipo"), ms)
    except (httpx.HTTPError, ValueError) as exc:
        ms = round((time.perf_counter() - inicio) * 1000)
        return ResultadoConsulta(id_, pregunta, None, None, ms, type(exc).__name__)


def resumir(resultados: list[ResultadoConsulta]) -> dict:
    tiempos = [r.ms for r in resultados if r.ok]
    return {
        "enviadas": len(resultados),
        "correctas": len(tiempos),
        "con_error": len(resultados) - len(tiempos),
        "todas_sin_errores": len(tiempos) == len(resultados) > 0,
        "tiempo_promedio_ms": round(statistics.fmean(tiempos)) if tiempos else None,
        "tiempo_mediana_ms": round(statistics.median(tiempos)) if tiempos else None,
        "tiempo_maximo_ms": max(tiempos) if tiempos else None,
    }


async def ejecutar_carga(
    url: str,
    preguntas: list[tuple[str, str]],
    transporte: httpx.AsyncBaseTransport | None = None,
) -> ReporteCarga:
    """``preguntas`` son pares (id, texto); se envían todas a la vez."""
    url = url.rstrip("/")
    async with httpx.AsyncClient(timeout=TIMEOUT_S, transport=transporte) as cliente:
        inicio = time.perf_counter()
        try:
            await cliente.get(f"{url}/health")
        except httpx.HTTPError:
            logger.warning("El servicio no respondió al calentamiento; se mide igual")
        calentamiento = time.perf_counter() - inicio

        salida = asyncio.Event()
        tareas = [asyncio.create_task(_consultar(cliente, url, i, p, salida)) for i, p in preguntas]
        inicio = time.perf_counter()
        salida.set()
        resultados = list(await asyncio.gather(*tareas))
        total = time.perf_counter() - inicio
    return ReporteCarga(
        fecha=datetime.now().isoformat(timespec="seconds"),
        url=url,
        concurrencia=len(preguntas),
        calentamiento_s=round(calentamiento, 1),
        total_s=round(total, 1),
        resumen=resumir(resultados),
        resultados=resultados,
    )


def reporte_markdown(rep: ReporteCarga) -> str:
    r = rep.resumen
    veredicto = "se respondieron todas sin errores" if r["todas_sin_errores"] else "hubo errores"
    promedio = (
        f"{r['tiempo_promedio_ms'] / 1000:.1f} s".replace(".", ",")
        if r["tiempo_promedio_ms"]
        else "—"
    )
    lineas = [
        "# Prueba de carga (HU17)",
        "",
        f"- **Fecha:** {rep.fecha}",
        f"- **Servicio:** {rep.url}",
        f"- **Consultas simultáneas:** {rep.concurrencia}",
        f"- **Calentamiento previo (`/health`):** {rep.calentamiento_s} s, fuera de la medición",
        f"- **Duración total de la tanda:** {rep.total_s} s",
        "",
        "## Resultado",
        "",
        f"Con {rep.concurrencia} consultas simultáneas {veredicto}: {r['correctas']} de "
        f"{r['enviadas']} correctas, {r['con_error']} con error.",
        "",
        "| Tiempo de respuesta | Valor |",
        "|---|---|",
        f"| Promedio | **{promedio}** |",
        f"| Mediana | {r['tiempo_mediana_ms']} ms |",
        f"| Máximo | {r['tiempo_maximo_ms']} ms |",
        "",
        "## Detalle",
        "",
        "| ID | Pregunta | Estado | Tipo | Tiempo (ms) | Error |",
        "|---|---|---|---|---|---|",
    ]
    for c in rep.resultados:
        lineas.append(
            f"| {c.id} | {c.pregunta} | {c.estado or '—'} | {c.tipo or '—'} | {c.ms} | "
            f"{c.error or ''} |"
        )
    return "\n".join(lineas) + "\n"


def guardar_reporte(rep: ReporteCarga, directorio: Path) -> tuple[Path, Path]:
    directorio.mkdir(parents=True, exist_ok=True)
    base = f"carga_{rep.fecha.replace(':', '').replace('-', '')}"
    ruta_json, ruta_md = directorio / f"{base}.json", directorio / f"{base}.md"
    ruta_json.write_text(
        json.dumps(asdict(rep), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    ruta_md.write_text(reporte_markdown(rep), encoding="utf-8")
    logger.info("Reporte guardado", extra={"json": str(ruta_json), "markdown": str(ruta_md)})
    return ruta_json, ruta_md
