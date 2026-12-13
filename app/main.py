"""Punto de entrada de la API (FastAPI)."""

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import __version__
from app.api import deps
from app.api.routes import admin, chat, feedback, health
from app.core.config import obtener_configuracion
from app.core.logging import configurar_logging

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Respeta los overrides de las pruebas para no leer el .env ni el índice reales
    settings = app.dependency_overrides.get(obtener_configuracion, obtener_configuracion)()
    logger.info(
        "API iniciada",
        extra={
            "version": __version__,
            "modelo_llm": settings.gemini_llm_model,
            "modelo_embeddings": settings.gemini_embedding_model,
        },
    )
    if settings.admin_api_key is not None and len(settings.admin_api_key.get_secret_value()) < 32:
        logger.warning(
            "ADMIN_API_KEY tiene menos de 32 caracteres: usa una clave larga y aleatoria",
            extra={"longitud": len(settings.admin_api_key.get_secret_value())},
        )
    if settings.turso_database_url is None or settings.turso_auth_token is None:
        logger.warning(
            "Turso no está configurado (TURSO_DATABASE_URL y TURSO_AUTH_TOKEN): "
            "las calificaciones responderán 503"
        )
    # Precalienta el servicio para que la primera consulta no pague la carga del índice (en
    # Render el servicio se duerme y despierta con una consulta). Si falla, arranca igual:
    # /api/chat responde 503 hasta que haya índice.
    try:
        await asyncio.to_thread(deps.obtener_servicio_chat, settings)
    except Exception:
        logger.warning("No se pudo precalentar el servicio de chat", exc_info=True)
    yield
    logger.info("API detenida")


def crear_app() -> FastAPI:
    settings = obtener_configuracion()
    configurar_logging(
        settings.log_level,
        settings.log_json,
        secretos=[
            clave.get_secret_value()
            for clave in (
                settings.google_api_key,
                settings.admin_api_key,
                settings.turso_auth_token,
            )
            if clave is not None
        ],
    )

    app = FastAPI(
        title=settings.app_name,
        version=__version__,
        description="API RAG para consultar las normas de trabajos de grado.",
        lifespan=lifespan,
    )

    # Va antes que CORS (el último agregado queda más afuera): así el 500 también lleva las
    # cabeceras CORS y el navegador puede leer el mensaje. Un exception_handler(Exception)
    # lo resuelve Starlette por fuera de CORS.
    @app.middleware("http")
    async def _error_no_controlado(request: Request, call_next):
        try:
            return await call_next(request)
        except Exception:
            logger.exception("Error no controlado", extra={"ruta": request.url.path})
            return JSONResponse(status_code=500, content={"detail": "Error interno del servidor"})

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_origin_regex=settings.cors_origin_regex,
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
        # Sin esto el navegador no deja leer Retry-After entre Vercel y Render (orígenes distintos)
        expose_headers=["Retry-After"],
    )

    app.include_router(chat.router)
    app.include_router(feedback.router)
    app.include_router(health.router)
    app.include_router(admin.router)
    return app


app = crear_app()
