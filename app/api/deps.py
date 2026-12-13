"""Dependencias compartidas por las rutas."""

import logging
import secrets
import threading
from functools import lru_cache
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request, Response, status

from app.core.config import Settings, obtener_configuracion
from app.core.limite import LimitadorPorClave
from app.services.calificaciones import AlmacenCalificaciones
from app.services.turso import ClienteTurso

logger = logging.getLogger(__name__)

MENSAJE_SERVICIO_NO_DISPONIBLE = (
    "El servicio no está disponible en este momento. Intenta de nuevo en unos minutos."
)

SettingsDep = Annotated[Settings, Depends(obtener_configuracion)]


MENSAJE_DEMASIADAS_CONSULTAS = (
    "Hiciste muchas consultas seguidas. Espera un momento e intenta de nuevo."
)


@lru_cache
def _limitador(nombre: str, maximo: int) -> LimitadorPorClave:
    """Un limitador por finalidad (chat, calificaciones, administración) con su propio tope."""
    return LimitadorPorClave(maximo)


def reiniciar_limitadores() -> None:
    _limitador.cache_clear()


def _ip_del_cliente(request: Request) -> str:
    """Detrás del proxy de Render todas las conexiones llegan desde su IP: se usa la de
    ``X-Forwarded-For``. Un cliente que la falsee solo esquiva su propio límite."""
    reenviada = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return reenviada or (request.client.host if request.client else "desconocida")


def _exigir_cupo(nombre: str, maximo: int, clave: str) -> None:
    if maximo == 0:
        return
    espera = _limitador(nombre, maximo).intentar(clave)
    if espera is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=MENSAJE_DEMASIADAS_CONSULTAS,
            headers={"Retry-After": str(espera)},
        )


def limitar_consultas(request: Request, settings: SettingsDep) -> None:
    """Responde 429 con ``Retry-After`` si la IP, o todas las IP juntas, superan lo permitido.

    El tope global va después del de la IP: una IP ya rechazada no gasta cupo de las demás. Existe
    porque una IP inventada en ``X-Forwarded-For`` esquiva el tope por IP, y lo que se protege es
    la cuota diaria de Gemini, que es una sola.
    """
    _exigir_cupo("chat", settings.limite_chat_por_minuto, _ip_del_cliente(request))
    _exigir_cupo("chat_global", settings.limite_chat_global_por_minuto, "global")


def limitar_calificaciones(request: Request, settings: SettingsDep) -> None:
    _exigir_cupo(
        "calificaciones", settings.limite_calificaciones_por_minuto, _ip_del_cliente(request)
    )


def verificar_admin(
    settings: SettingsDep,
    response: Response,
    x_admin_key: Annotated[str | None, Header(description="Clave de administrador")] = None,
) -> None:
    """Exige la cabecera ``X-Admin-Key`` con el valor de ``ADMIN_API_KEY``.

    Las claves incorrectas se cuentan en conjunto (no por IP, que se puede falsear) y, pasado el
    tope, responden 429. La clave correcta nunca se bloquea: nadie puede dejar fuera al
    administrador inundando de intentos. Lo que hace inviable adivinar la clave es su longitud
    (ver el aviso de arranque en ``app.main``). Las respuestas no se guardan en caché.
    """
    response.headers["Cache-Control"] = "no-store"
    if settings.admin_api_key is None or not settings.admin_api_key.get_secret_value():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Endpoint administrativo deshabilitado: configure ADMIN_API_KEY.",
        )
    esperado = settings.admin_api_key.get_secret_value().encode()
    if x_admin_key is None or not secrets.compare_digest(x_admin_key.encode(), esperado):
        _exigir_cupo("admin_fallos", settings.limite_admin_fallos_por_minuto, "global")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Clave de administrador inválida."
        )


@lru_cache
def _almacen_calificaciones(url: str, token: str, max_filas: int) -> AlmacenCalificaciones:
    return AlmacenCalificaciones(ClienteTurso(url, token), max_filas)


def reiniciar_almacen_calificaciones() -> None:
    _almacen_calificaciones.cache_clear()


def obtener_almacen_calificaciones(settings: SettingsDep) -> AlmacenCalificaciones:
    """Devuelve el almacén de calificaciones o responde 503 si Turso no está configurado."""
    if settings.turso_database_url is None or settings.turso_auth_token is None:
        logger.error("Faltan TURSO_DATABASE_URL o TURSO_AUTH_TOKEN: no se guardan calificaciones")
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, MENSAJE_SERVICIO_NO_DISPONIBLE)
    return _almacen_calificaciones(
        settings.turso_database_url,
        settings.turso_auth_token.get_secret_value(),
        settings.calificaciones_max_filas,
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
