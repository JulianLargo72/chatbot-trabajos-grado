"""Cliente mínimo de Turso (libSQL) sobre HTTP, con el protocolo ``/v2/pipeline``.

Usa ``httpx``, que ya es dependencia de la aplicación: no hace falta un controlador nativo. Las
sentencias siempre llevan los valores como argumentos, nunca dentro del texto SQL. El token solo
viaja en la cabecera ``Authorization`` y los errores no incluyen la respuesta del servidor, para
que no lleguen a los logs ni al estudiante.
"""

from collections.abc import Sequence
from typing import Any

import httpx

Valor = str | int | float | bool | None
Sentencia = tuple[str, Sequence[Valor]]
Filas = list[list[Valor]]


class TursoError(Exception):
    """Turso no respondió o rechazó la sentencia. El mensaje es seguro de registrar."""


def url_https(url: str) -> str:
    """``libsql://x.turso.io`` se consulta por ``https://x.turso.io``."""
    if url.startswith("libsql://"):
        url = "https://" + url.removeprefix("libsql://")
    return url.rstrip("/")


def _codificar(valor: Valor) -> dict[str, Any]:
    if valor is None:
        return {"type": "null"}
    if isinstance(valor, bool | int):
        return {"type": "integer", "value": str(int(valor))}
    if isinstance(valor, float):
        return {"type": "float", "value": valor}
    return {"type": "text", "value": valor}


def _decodificar(celda: dict[str, Any]) -> Valor:
    tipo = celda["type"]
    if tipo == "null":
        return None
    if tipo == "integer":
        return int(celda["value"])
    if tipo == "float":
        return float(celda["value"])
    if tipo == "text":
        return str(celda["value"])
    raise TursoError(f"Tipo de dato no admitido: {tipo}")


class ClienteTurso:
    """Ejecuta sentencias SQL en una base de Turso. Es seguro usarlo desde varios hilos."""

    def __init__(
        self,
        url: str,
        token: str,
        *,
        timeout: float = 10.0,
        transporte: httpx.BaseTransport | None = None,
    ) -> None:
        # Sin follow_redirects: una redirección no debe llevar el token a otro destino
        self._http = httpx.Client(
            base_url=url_https(url),
            headers={"Authorization": f"Bearer {token}"},
            timeout=timeout,
            transport=transporte,
        )

    def ejecutar(self, sentencias: Sequence[Sentencia]) -> list[Filas]:
        """Ejecuta las sentencias en orden, en una petición, y devuelve las filas de cada una."""
        cuerpo = {
            "requests": [
                {
                    "type": "execute",
                    "stmt": {"sql": sql, "args": [_codificar(a) for a in argumentos]},
                }
                for sql, argumentos in sentencias
            ]
            + [{"type": "close"}]
        }
        try:
            respuesta = self._http.post("/v2/pipeline", json=cuerpo)
            respuesta.raise_for_status()
            resultados = respuesta.json()["results"][: len(sentencias)]
            if len(resultados) != len(sentencias):
                raise TursoError("Turso respondió con menos resultados de los esperados")
            if any(r["type"] != "ok" for r in resultados):
                raise TursoError("Turso rechazó una sentencia")
            return [
                [[_decodificar(c) for c in fila] for fila in r["response"]["result"]["rows"]]
                for r in resultados
            ]
        except TursoError:
            raise
        except httpx.HTTPStatusError as exc:
            raise TursoError(f"Turso respondió {exc.response.status_code}") from None
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            # ``from None``: el texto original podría traer la URL o partes de la respuesta
            raise TursoError(f"No se pudo consultar Turso ({type(exc).__name__})") from None
