"""Logging estructurado.

En modo JSON cada línea es un objeto con fecha, nivel, módulo, mensaje y los campos extra
pasados con ``logger.info("...", extra={"campo": valor})``. Sirve como evidencia verificable
(logs) para la definición de terminado.
"""

import json
import logging
import re
import sys
from collections.abc import Iterable
from datetime import UTC, datetime

# Atributos estándar de LogRecord que no se repiten como campos extra.
_ATRIBUTOS_ESTANDAR = set(vars(logging.makeLogRecord({}))) | {"message", "asctime"}


# Una clave de Google nunca debe llegar a los logs, ni siquiera dentro del texto de un error
_CLAVE_GOOGLE = re.compile(r"AIza[0-9A-Za-z_\-]{20,}")
_OCULTO = "[oculto]"
_secretos: tuple[str, ...] = ()


def _ocultar(texto: str) -> str:
    """Sustituye las claves de Google y los secretos configurados que aparezcan en ``texto``."""
    texto = _CLAVE_GOOGLE.sub(_OCULTO, texto)
    for secreto in _secretos:
        texto = texto.replace(secreto, _OCULTO)
    return texto


def _campos_extra(record: logging.LogRecord) -> dict[str, object]:
    """Campos pasados con ``extra={...}`` (todo lo que no es estándar de LogRecord)."""
    return {
        clave: valor
        for clave, valor in vars(record).items()
        if clave not in _ATRIBUTOS_ESTANDAR and not clave.startswith("_")
    }


class TextFormatter(logging.Formatter):
    """Formato legible para la terminal que también muestra los campos extra."""

    def __init__(self) -> None:
        super().__init__("%(asctime)s | %(levelname)-8s | %(name)s | %(message)s")

    def format(self, record: logging.LogRecord) -> str:
        linea = super().format(record)
        extra = _campos_extra(record)
        if extra:
            linea += " | " + " ".join(f"{clave}={valor}" for clave, valor in extra.items())
        return _ocultar(linea)


class JsonFormatter(logging.Formatter):
    """Convierte cada registro en una línea JSON."""

    def format(self, record: logging.LogRecord) -> str:
        datos: dict[str, object] = {
            "ts": datetime.fromtimestamp(record.created, tz=UTC).isoformat(),
            "nivel": record.levelname,
            "logger": record.name,
            "mensaje": record.getMessage(),
        }
        datos.update(_campos_extra(record))
        if record.exc_info:
            datos["excepcion"] = self.formatException(record.exc_info)
        return _ocultar(json.dumps(datos, ensure_ascii=False, default=str))


def configurar_logging(
    level: str = "INFO", json_format: bool = True, secretos: Iterable[str] = ()
) -> None:
    """Configura el logger raíz. Es idempotente: se puede llamar varias veces.

    ``secretos`` son valores (claves de API) que se ocultan si aparecen en cualquier log.
    """
    global _secretos
    # Un secreto muy corto taparía texto corriente: solo se ocultan los de 8 caracteres o más
    _secretos = tuple(s for s in secretos if len(s) >= 8)
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter() if json_format else TextFormatter())

    raiz = logging.getLogger()
    raiz.handlers.clear()
    raiz.addHandler(handler)
    raiz.setLevel(level)

    # Librerías muy verbosas: solo advertencias.
    for ruidoso in ("httpx", "httpcore", "chromadb", "google_genai", "urllib3"):
        logging.getLogger(ruidoso).setLevel(logging.WARNING)
