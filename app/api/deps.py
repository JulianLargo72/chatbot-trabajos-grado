"""Dependencias compartidas por las rutas."""

import logging
import secrets
import threading
from functools import lru_cache
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request, status

from app.core.config import Settings, obtener_configuracion
from app.core.limite import LimitadorPorClave

logger = logging.getLogger(__name__)

MENSAJE_SERVICIO_NO_DISPONIBLE = (
    "El servicio no está disponible en este momento. Intenta de nuevo en unos minutos."
)

SettingsDep = Annotated[Settings, Depends(obtener_configuracion)]


def verificar_admin(
    settings: SettingsDep,
    x_admin_key: Annotated[str | None, Header(description="Clave de administrador")] = None,
) -> None:
    """Exige la cabecera ``X-Admin-Key`` con el valor de ``ADMIN_API_KEY``."""
    if settings.admin_api_key is None or not settings.admin_api_key.get_secret_value():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Endpoint administrativo deshabilitado: configure ADMIN_API_KEY.",
        )
    esperado = settings.admin_api_key.get_secret_value().encode()
    if x_admin_key is None or not secrets.compare_digest(x_admin_key.encode(), esperado):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Clave de administrador inválida."
        )


@lru_cache
def _limitador_chat(maximo: int) -> LimitadorPorClave:
    return LimitadorPorClave(maximo)


def reiniciar_limitador_chat() -> None:
    _limitador_chat.cache_clear()


def _ip_del_cliente(request: Request) -> str:
    """Detrás del proxy de Render todas las conexiones llegan desde su IP: se usa la de
    ``X-Forwarded-For``. Un cliente que la falsee solo esquiva su propio límite."""
    reenviada = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return reenviada or (request.client.host if request.client else "desconocida")


def limitar_consultas(request: Request, settings: SettingsDep) -> None:
    """Responde 429 con ``Retry-After`` si la IP supera las consultas por minuto permitidas."""
    maximo = settings.limite_chat_por_minuto
    if maximo == 0:
        return
    espera = _limitador_chat(maximo).intentar(_ip_del_cliente(request))
    if espera is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Hiciste muchas consultas seguidas. Espera un momento e intenta de nuevo.",
            headers={"Retry-After": str(espera)},
        )


# ------------------------------------------------------------------ Servicio de chat
# Se construye una sola vez por proceso (abre el índice y prepara los modelos) y se reutiliza
# en todas las consultas. Una reindexación administrativa lo invalida para recargarlo (también
# relee el registro de documentos del corpus).
_servicio_chat = None
_candado_chat = threading.Lock()


def obtener_servicio_chat(settings: SettingsDep):
    """Devuelve el ``ChatService`` compartido o responde 503 si no hay índice."""
    global _servicio_chat
    if _servicio_chat is None:
        with _candado_chat:
            if _servicio_chat is None:
                from app.services.chat import crear_servicio_chat

                try:
                    _servicio_chat = crear_servicio_chat(settings)
                except (RuntimeError, ValueError) as exc:
                    # índice vacío, falta la clave, modelo distinto o registro inválido: el
                    # detalle (rutas, claves) queda en el log y no se envía al cliente
                    logger.error("No se pudo crear el servicio de chat", exc_info=True)
                    raise HTTPException(
                        status.HTTP_503_SERVICE_UNAVAILABLE, MENSAJE_SERVICIO_NO_DISPONIBLE
                    ) from exc
    return _servicio_chat


def invalidar_servicio_chat() -> None:
    global _servicio_chat
    with _candado_chat:
        _servicio_chat = None
