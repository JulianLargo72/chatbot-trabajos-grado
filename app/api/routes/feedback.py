"""POST /api/feedback: el estudiante califica una respuesta (HU14).

No llama a Gemini: solo valida y guarda en Turso, así que no gasta cuota del modelo.
"""

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.api.deps import (
    MENSAJE_SERVICIO_NO_DISPONIBLE,
    limitar_calificaciones,
    obtener_almacen_calificaciones,
)
from app.schemas.calificacion import CalificacionRequest
from app.services.calificaciones import AlmacenCalificaciones
from app.services.turso import TursoError

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["calificaciones"])


@router.post(
    "/feedback",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(limitar_calificaciones)],
    summary="Califica una respuesta como útil o no útil",
    responses={
        422: {"description": "Datos inválidos o demasiado largos"},
        429: {"description": "Demasiadas calificaciones desde la misma IP (ver Retry-After)"},
        503: {"description": "No se pudo guardar la calificación"},
    },
)
def calificar(
    solicitud: CalificacionRequest,
    almacen: Annotated[AlmacenCalificaciones, Depends(obtener_almacen_calificaciones)],
) -> Response:
    """Registra la pregunta, la respuesta, las fuentes y la valoración, sin datos personales."""
    try:
        almacen.guardar(solicitud)
    except TursoError as exc:
        logger.error("No se pudo guardar la calificación", exc_info=True)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, MENSAJE_SERVICIO_NO_DISPONIBLE
        ) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
