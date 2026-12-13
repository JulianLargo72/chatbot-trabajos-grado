"""Rutas administrativas: reindexar el corpus (HU04) y consultar las calificaciones (HU14)."""

import logging
import threading
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel

from app.api.deps import (
    MENSAJE_SERVICIO_NO_DISPONIBLE,
    SettingsDep,
    invalidar_servicio_chat,
    obtener_almacen_calificaciones,
    verificar_admin,
)
from app.rag.index_store import ModeloEmbeddingsDistintoError
from app.schemas.calificacion import ListaCalificaciones
from app.services.calificaciones import AlmacenCalificaciones
from app.services.ingestion import ingestar
from app.services.turso import TursoError

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/admin", tags=["administración"])

# Evita dos ingestas simultáneas sobre el mismo índice.
_candado = threading.Lock()


class ArchivoIngesta(BaseModel):
    archivo: str
    estado: str
    paginas: int
    fragmentos: int
    vectores: int


class IngestaResponse(BaseModel):
    documentos: int
    paginas: int
    fragmentos: int
    vectores: int
    dimension: int
    modelo_embeddings: str
    verificacion_ok: bool
    segundos: float
    archivos: list[ArchivoIngesta]
    sin_registro: list[str] = []


@router.post(
    "/ingest",
    response_model=IngestaResponse,
    summary="Actualiza el índice con los PDF de data/corpus",
    dependencies=[Depends(verificar_admin)],
    responses={
        401: {"description": "Clave inválida"},
        429: {"description": "Demasiadas peticiones administrativas (ver Retry-After)"},
        409: {"description": "Ingesta en curso"},
        422: {"description": "Registro de documentos inválido"},
    },
)
def ingest(settings: SettingsDep, reset: bool = False) -> IngestaResponse:
    """Ingesta incremental: solo procesa PDF nuevos o modificados (``reset=true`` reconstruye)."""
    if not _candado.acquire(blocking=False):
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya hay una ingesta en curso.")
    try:
        resultado = ingestar(settings, reset=reset)
    except ModeloEmbeddingsDistintoError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(exc)) from exc
    except ValueError as exc:  # data/corpus/documentos.json mal formado
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
    finally:
        _candado.release()
        # Aunque falle: con reset=true el índice pudo borrarse a medias y el chat debe recargarlo
        invalidar_servicio_chat()
    logger.info("Ingesta solicitada por API", extra={"vectores": resultado.vectores})
    return IngestaResponse(
        **{k: v for k, v in resultado.como_dict().items() if k in IngestaResponse.model_fields}
    )


@router.get(
    "/calificaciones",
    response_model=ListaCalificaciones,
    summary="Lista las calificaciones de los estudiantes, las más recientes primero",
    dependencies=[Depends(verificar_admin)],
    responses={
        401: {"description": "Clave inválida"},
        429: {"description": "Demasiadas peticiones administrativas (ver Retry-After)"},
        503: {"description": "No se pudo leer el almacén de calificaciones"},
    },
)
def listar_calificaciones(
    almacen: Annotated[AlmacenCalificaciones, Depends(obtener_almacen_calificaciones)],
    limite: Annotated[int, Query(ge=1, le=100)] = 50,
    desplazamiento: Annotated[int, Query(ge=0, le=100_000)] = 0,
) -> ListaCalificaciones:
    try:
        return almacen.listar(limite, desplazamiento)
    except TursoError as exc:
        logger.error("No se pudieron leer las calificaciones", exc_info=True)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, MENSAJE_SERVICIO_NO_DISPONIBLE
        ) from exc
