"""Almacenamiento de las calificaciones de respuestas (HU14).

Se guardan en Turso (libSQL) con consultas parametrizadas, así sobreviven al disco efímero de
Render. Solo guarda la pregunta, la respuesta, las fuentes, el tipo y la valoración: nunca la IP ni
otro dato del estudiante.
"""

import json
import re
from datetime import UTC, datetime

from app.schemas.calificacion import (
    CalificacionRegistrada,
    CalificacionRequest,
    ListaCalificaciones,
    ResumenCalificaciones,
)
from app.services.turso import ClienteTurso, Filas, Sentencia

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
    que un abuso del endpoint público no llene la base."""

    def __init__(self, turso: ClienteTurso, max_filas: int = 5000) -> None:
        self._turso = turso
        self._max_filas = max_filas
        self._esquema_listo = False

    def _ejecutar(self, sentencias: list[Sentencia]) -> list[Filas]:
        """La tabla se crea en la primera operación que funcione, en la misma petición."""
        if self._esquema_listo:
            return self._turso.ejecutar(sentencias)
        resultados = self._turso.ejecutar([(_ESQUEMA, []), *sentencias])
        self._esquema_listo = True
        return resultados[1:]

    def guardar(self, calificacion: CalificacionRequest) -> None:
        fuentes = json.dumps([f.model_dump() for f in calificacion.fuentes], ensure_ascii=False)
        creada_en = datetime.now(UTC).isoformat(timespec="seconds")
        self._ejecutar(
            [
                (
                    "INSERT INTO calificaciones"
                    " (creada_en, pregunta, respuesta, fuentes, tipo, util)"
                    " VALUES (?, ?, ?, ?, ?, ?)",
                    [
                        creada_en,
                        ocultar_datos_personales(calificacion.pregunta),
                        ocultar_datos_personales(calificacion.respuesta),
                        fuentes,
                        calificacion.tipo,
                        calificacion.util,
                    ],
                ),
                (
                    "DELETE FROM calificaciones"
                    " WHERE id <= (SELECT MAX(id) FROM calificaciones) - ?",
                    [self._max_filas],
                ),
            ]
        )

    def listar(self, limite: int, desplazamiento: int = 0) -> ListaCalificaciones:
        """Las más recientes primero, con el resumen de todo lo guardado."""
        resumen, filas = self._ejecutar(
            [
                ("SELECT COUNT(*), COALESCE(SUM(util), 0) FROM calificaciones", []),
                (
                    "SELECT id, creada_en, pregunta, respuesta, fuentes, tipo, util"
                    " FROM calificaciones ORDER BY id DESC LIMIT ? OFFSET ?",
                    [limite, desplazamiento],
                ),
            ]
        )
        total, utiles = int(resumen[0][0] or 0), int(resumen[0][1] or 0)
        return ListaCalificaciones(
            resumen=ResumenCalificaciones(total=total, utiles=utiles, no_utiles=total - utiles),
            calificaciones=[
                CalificacionRegistrada.model_validate(
                    {
                        "id": id_,
                        "creada_en": creada_en,
                        "pregunta": pregunta,
                        "respuesta": respuesta,
                        "fuentes": json.loads(str(fuentes)),
                        "tipo": tipo,
                        "util": bool(util),
                    }
                )
                for id_, creada_en, pregunta, respuesta, fuentes, tipo, util in filas
            ],
        )
