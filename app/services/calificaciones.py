"""Almacenamiento de las calificaciones de respuestas (HU14).

SQLite con consultas parametrizadas. Solo guarda la pregunta, la respuesta, las fuentes, el tipo
y la valoración: nunca la IP ni otro dato del estudiante. El disco de Render gratuito es
efímero, así que los datos se pierden cuando el servicio se duerme o se redespliega.
"""

import json
import re
import sqlite3
import threading
from collections.abc import Iterator
from contextlib import closing, contextmanager
from datetime import UTC, datetime
from pathlib import Path

from app.schemas.calificacion import (
    CalificacionRegistrada,
    CalificacionRequest,
    FuenteCalificada,
    ListaCalificaciones,
    ResumenCalificaciones,
)

# Datos personales que el estudiante pudo escribir sin querer: se tapan antes de guardar
_CORREO = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_TELEFONO = re.compile(r"(?<!\d)(?:\+?\d[\d ().-]{5,}\d)(?!\d)")
_NUMERO_LARGO = re.compile(r"\d{7,}")


def ocultar_datos_personales(texto: str) -> str:
    """Tapa correos, números de 7+ dígitos seguidos y teléfonos con separadores (9+ dígitos)."""
    texto = _CORREO.sub("[correo]", texto)
    texto = _NUMERO_LARGO.sub("[número]", texto)
    return _TELEFONO.sub(
        lambda m: "[número]" if sum(c.isdigit() for c in m[0]) >= 9 else m[0], texto
    )


_ESQUEMA = """
CREATE TABLE IF NOT EXISTS calificaciones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    creada_en TEXT NOT NULL,
    pregunta TEXT NOT NULL,
    respuesta TEXT NOT NULL,
    fuentes TEXT NOT NULL,
    tipo TEXT NOT NULL,
    util INTEGER NOT NULL CHECK (util IN (0, 1))
)
"""


class AlmacenCalificaciones:
    """Guarda hasta ``max_filas`` calificaciones: al superarlas descarta las más antiguas, para
    que un abuso del endpoint público no llene el disco."""

    def __init__(self, ruta: Path, max_filas: int = 5000) -> None:
        self._ruta = ruta
        self._max_filas = max_filas
        self._cerrojo = threading.Lock()
        ruta.parent.mkdir(parents=True, exist_ok=True)
        with self._conexion() as conexion:
            conexion.execute(_ESQUEMA)

    @contextmanager
    def _conexion(self) -> Iterator[sqlite3.Connection]:
        # Una conexión por operación: sqlite3 no comparte conexiones entre hilos
        with closing(sqlite3.connect(self._ruta, timeout=5)) as conexion, conexion:
            yield conexion

    def guardar(self, calificacion: CalificacionRequest) -> None:
        fuentes = json.dumps([f.model_dump() for f in calificacion.fuentes], ensure_ascii=False)
        creada_en = datetime.now(UTC).isoformat(timespec="seconds")
        with self._cerrojo, self._conexion() as conexion:
            conexion.execute(
                "INSERT INTO calificaciones (creada_en, pregunta, respuesta, fuentes, tipo, util)"
                " VALUES (?, ?, ?, ?, ?, ?)",
                (
                    creada_en,
                    ocultar_datos_personales(calificacion.pregunta),
                    ocultar_datos_personales(calificacion.respuesta),
                    fuentes,
                    calificacion.tipo,
                    int(calificacion.util),
                ),
            )
            conexion.execute(
                "DELETE FROM calificaciones WHERE id <= (SELECT MAX(id) FROM calificaciones) - ?",
                (self._max_filas,),
            )

    def listar(self, limite: int, desplazamiento: int = 0) -> ListaCalificaciones:
        """Las más recientes primero, con el resumen de todo lo guardado."""
        with self._conexion() as conexion:
            total, utiles = conexion.execute(
                "SELECT COUNT(*), COALESCE(SUM(util), 0) FROM calificaciones"
            ).fetchone()
            filas = conexion.execute(
                "SELECT id, creada_en, pregunta, respuesta, fuentes, tipo, util"
                " FROM calificaciones ORDER BY id DESC LIMIT ? OFFSET ?",
                (limite, desplazamiento),
            ).fetchall()
        return ListaCalificaciones(
            resumen=ResumenCalificaciones(total=total, utiles=utiles, no_utiles=total - utiles),
            calificaciones=[
                CalificacionRegistrada(
                    id=id_,
                    creada_en=creada_en,
                    pregunta=pregunta,
                    respuesta=respuesta,
                    fuentes=[FuenteCalificada(**f) for f in json.loads(fuentes)],
                    tipo=tipo,
                    util=bool(util),
                )
                for id_, creada_en, pregunta, respuesta, fuentes, tipo, util in filas
            ],
        )
