"""Usabilidad con estudiantes: puntaje SUS y tasa de éxito de las tareas (HU16).

Lee dos CSV que llena el asesor con los datos reales de la sesión (no hay datos de ejemplo en el
repositorio; ver ``docs/usabilidad.md``):

- ``sus.csv``: ``participante,p1,...,p10`` con respuestas de 1 a 5.
- ``tareas.csv``: ``participante,tarea,exito`` (``1``/``0`` o ``si``/``no``) y, opcional,
  ``tiempo_s``.

El puntaje SUS de cada participante se calcula así: en los ítems impares (redactados en positivo)
se resta 1 a la respuesta; en los pares (en negativo) se resta la respuesta a 5; la suma de los 10
ítems, de 0 a 40, se multiplica por 2,5 para llegar a una escala de 0 a 100.
"""

import csv
import json
import logging
import statistics
from dataclasses import asdict, dataclass, field
from datetime import datetime
from pathlib import Path

logger = logging.getLogger(__name__)

N_ITEMS = 10
MIN_PARTICIPANTES = 5  # criterio de aceptación de HU16
PROMEDIO_SUS = 68  # referencia de Sauro y Lewis: el SUS promedio de muchos estudios
UMBRAL_ACEPTABLE = 70  # a partir de aquí la usabilidad se considera aceptable (Bangor et al.)

ITEMS = [
    "Creo que me gustaría utilizar este sistema con frecuencia.",
    "Encontré el sistema innecesariamente complejo.",
    "Pensé que el sistema era fácil de usar.",
    "Creo que necesitaría el apoyo de un técnico para poder utilizar este sistema.",
    "Encontré que las diversas funciones de este sistema estaban bien integradas.",
    "Pensé que había demasiada inconsistencia en este sistema.",
    "Imagino que la mayoría de las personas aprenderían a utilizar este sistema muy rápidamente.",
    "Encontré el sistema muy complicado de usar.",
    "Me sentí muy seguro al utilizar el sistema.",
    "Necesité aprender muchas cosas antes de poder continuar con el sistema.",
]

_SI = {"1", "si", "sí", "s", "true", "x"}
_NO = {"0", "no", "n", "false"}


class DatosInvalidosError(ValueError):
    """El CSV tiene un valor fuera de rango, un participante repetido o una columna ausente."""


def puntaje_sus(respuestas: list[int]) -> float:
    """Puntaje de 0 a 100 de un participante a partir de sus 10 respuestas (1 a 5)."""
    if len(respuestas) != N_ITEMS or any(not 1 <= r <= 5 for r in respuestas):
        raise DatosInvalidosError("El SUS necesita 10 respuestas, cada una de 1 a 5.")
    suma = sum(r - 1 if i % 2 == 0 else 5 - r for i, r in enumerate(respuestas))
    return suma * 2.5


def calificacion(puntaje: float) -> str:
    """Lectura cualitativa aproximada del puntaje (escala de adjetivos de Bangor et al.)."""
    if puntaje >= 85:
        return "excelente"
    if puntaje >= UMBRAL_ACEPTABLE:
        return "buena"
    if puntaje >= 50:
        return "regular"
    return "deficiente"


def _filas(ruta: Path) -> list[dict[str, str]]:
    # utf-8-sig: Excel agrega una marca al inicio al guardar como CSV UTF-8
    with ruta.open(newline="", encoding="utf-8-sig") as f:
        muestra = f.read(2048)
        f.seek(0)
        separador = ";" if muestra.count(";") > muestra.count(",") else ","
        lector = csv.DictReader(f, delimiter=separador)
        return [
            # las columnas de más (clave None) se ignoran
            {k.strip().lower(): (v or "").strip() for k, v in fila.items() if k is not None}
            for fila in lector
        ]


def leer_sus(ruta: Path) -> dict[str, list[int]]:
    respuestas: dict[str, list[int]] = {}
    for n, fila in enumerate(_filas(ruta), start=2):
        participante = fila.get("participante", "")
        if not participante:
            raise DatosInvalidosError(f"{ruta.name}, fila {n}: falta el participante.")
        if participante in respuestas:
            raise DatosInvalidosError(f"{ruta.name}: el participante {participante} está repetido.")
        try:
            valores = [int(fila[f"p{i}"]) for i in range(1, N_ITEMS + 1)]
        except (KeyError, ValueError) as exc:
            raise DatosInvalidosError(
                f"{ruta.name}, {participante}: faltan p1 a p10 o no son números."
            ) from exc
        puntaje_sus(valores)  # valida el rango
        respuestas[participante] = valores
    return respuestas


def _booleano(valor: str, donde: str) -> bool:
    v = valor.strip().lower()
    if v in _SI:
        return True
    if v in _NO:
        return False
    raise DatosInvalidosError(f"{donde}: «{valor}» no es sí/no (use 1/0 o si/no).")


def leer_tareas(ruta: Path) -> list[dict]:
    resultado = []
    vistos: set[tuple[str, str]] = set()
    for n, fila in enumerate(_filas(ruta), start=2):
        participante, tarea = fila.get("participante", ""), fila.get("tarea", "")
        if not participante or not tarea:
            raise DatosInvalidosError(f"{ruta.name}, fila {n}: faltan participante o tarea.")
        if (participante, tarea) in vistos:
            raise DatosInvalidosError(f"{ruta.name}: {participante} repite la tarea {tarea}.")
        vistos.add((participante, tarea))
        tiempo = fila.get("tiempo_s", "")
        try:
            tiempo_s = float(tiempo.replace(",", ".")) if tiempo else None
        except ValueError as exc:
            raise DatosInvalidosError(
                f"{ruta.name}, fila {n}: tiempo_s «{tiempo}» no es un número."
            ) from exc
        resultado.append(
            {
                "participante": participante,
                "tarea": tarea,
                "exito": _booleano(fila.get("exito", ""), f"{ruta.name}, fila {n}"),
                "tiempo_s": tiempo_s,
            }
        )
    return resultado


@dataclass
class ReporteUsabilidad:
    fecha: str
    participantes_sus: int
    participantes_tareas: int
    cumple_minimo: bool
    sus: dict
    tareas: dict
    advertencias: list[str] = field(default_factory=list)


def analizar(sus: dict[str, list[int]], tareas: list[dict]) -> ReporteUsabilidad:
    puntajes = {p: puntaje_sus(r) for p, r in sus.items()}
    valores = list(puntajes.values())
    por_tarea: dict[str, list[dict]] = {}
    for t in tareas:
        por_tarea.setdefault(t["tarea"], []).append(t)
    exitos = sum(t["exito"] for t in tareas)
    participantes_tareas = len({t["participante"] for t in tareas})

    advertencias = []
    if len(sus) < MIN_PARTICIPANTES:
        advertencias.append(
            f"Solo hay {len(sus)} participantes con SUS; el criterio de HU16 pide al menos "
            f"{MIN_PARTICIPANTES}."
        )
    if participantes_tareas < MIN_PARTICIPANTES:
        advertencias.append(
            f"Solo hay {participantes_tareas} participantes con tareas; el criterio pide al menos "
            f"{MIN_PARTICIPANTES}."
        )
    solo_uno = set(sus) ^ {t["participante"] for t in tareas}
    if solo_uno:
        advertencias.append(
            "Participantes que aparecen en un solo archivo: " + ", ".join(sorted(solo_uno)) + "."
        )

    promedio = statistics.fmean(valores) if valores else None
    detalle_tareas = {}
    for nombre, filas in sorted(por_tarea.items()):
        tiempos = [t["tiempo_s"] for t in filas if t["tiempo_s"] is not None]
        detalle_tareas[nombre] = {
            "intentos": len(filas),
            "exitos": sum(t["exito"] for t in filas),
            "tasa_exito": round(100 * sum(t["exito"] for t in filas) / len(filas), 1),
            "tiempo_promedio_s": round(statistics.fmean(tiempos), 1) if tiempos else None,
        }
    return ReporteUsabilidad(
        fecha=datetime.now().isoformat(timespec="seconds"),
        participantes_sus=len(sus),
        participantes_tareas=participantes_tareas,
        cumple_minimo=len(sus) >= MIN_PARTICIPANTES and participantes_tareas >= MIN_PARTICIPANTES,
        sus={
            "promedio": round(promedio, 1) if promedio is not None else None,
            "mediana": round(statistics.median(valores), 1) if valores else None,
            "minimo": min(valores) if valores else None,
            "maximo": max(valores) if valores else None,
            "lectura": calificacion(promedio) if promedio is not None else None,
            "por_participante": puntajes,
        },
        tareas={
            "intentos": len(tareas),
            "exitos": exitos,
            "tasa_exito": round(100 * exitos / len(tareas), 1) if tareas else None,
            "por_tarea": detalle_tareas,
        },
        advertencias=advertencias,
    )


def _coma(valor: float | None, sufijo: str = "") -> str:
    return "—" if valor is None else f"{valor:.1f}".replace(".", ",") + sufijo


def reporte_markdown(rep: ReporteUsabilidad) -> str:
    sus, t = rep.sus, rep.tareas
    lineas = [
        "# Usabilidad con estudiantes (HU16)",
        "",
        f"- **Fecha del análisis:** {rep.fecha}",
        f"- **Participantes con SUS:** {rep.participantes_sus} · **con tareas:** "
        f"{rep.participantes_tareas} (mínimo del criterio: {MIN_PARTICIPANTES})",
        "",
    ]
    for aviso in rep.advertencias:
        lineas.append(f"> **Atención:** {aviso}")
    if rep.advertencias:
        lineas.append("")
    lineas += [
        "## Cuestionario SUS",
        "",
        f"**Puntaje promedio: {_coma(sus['promedio'])} de 100**"
        + (f" (lectura: {sus['lectura']})" if sus["lectura"] else ""),
        "",
        f"Mediana {_coma(sus['mediana'])}, mínimo {_coma(sus['minimo'])}, máximo "
        f"{_coma(sus['maximo'])}. Referencias: {PROMEDIO_SUS} es el promedio de muchos estudios y "
        f"{UMBRAL_ACEPTABLE} o más se considera usabilidad aceptable.",
        "",
        "| Participante | Puntaje SUS |",
        "|---|---|",
    ]
    for p, v in sus["por_participante"].items():
        lineas.append(f"| {p} | {_coma(v)} |")
    lineas += [
        "",
        "## Tareas",
        "",
        f"**Tasa de éxito global: {_coma(t['tasa_exito'], ' %')}** "
        f"({t['exitos']} de {t['intentos']} intentos).",
        "",
    ]
    # El tiempo es opcional: la columna solo aparece si se anotó en alguna tarea
    con_tiempo = any(d["tiempo_promedio_s"] is not None for d in t["por_tarea"].values())
    encabezado = "| Tarea | Intentos | Éxitos | Tasa de éxito |"
    separador = "|---|---|---|---|"
    if con_tiempo:
        encabezado += " Tiempo promedio (s) |"
        separador += "---|"
    lineas += [encabezado, separador]
    for nombre, d in t["por_tarea"].items():
        fila = f"| {nombre} | {d['intentos']} | {d['exitos']} | {_coma(d['tasa_exito'], ' %')} |"
        lineas.append(fila + (f" {_coma(d['tiempo_promedio_s'])} |" if con_tiempo else ""))
    return "\n".join(lineas) + "\n"


def guardar_reporte(rep: ReporteUsabilidad, directorio: Path) -> tuple[Path, Path]:
    directorio.mkdir(parents=True, exist_ok=True)
    base = f"usabilidad_{rep.fecha.replace(':', '').replace('-', '')}"
    ruta_json, ruta_md = directorio / f"{base}.json", directorio / f"{base}.md"
    ruta_json.write_text(
        json.dumps(asdict(rep), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    ruta_md.write_text(reporte_markdown(rep), encoding="utf-8")
    logger.info("Reporte guardado", extra={"json": str(ruta_json), "markdown": str(ruta_md)})
    return ruta_json, ruta_md
