"""Límite de consultas por cliente (ventana deslizante en memoria)."""

import math
import threading
import time
from collections import deque
from collections.abc import Callable

MAX_CLAVES = 10_000


class LimitadorPorClave:
    """Permite ``maximo`` consultas por ``ventana_s`` segundos para cada clave.

    Vive en memoria del proceso: sirve porque el servicio corre con un solo worker.
    """

    def __init__(
        self,
        maximo: int,
        ventana_s: float = 60.0,
        reloj: Callable[[], float] = time.monotonic,
    ) -> None:
        self._maximo = maximo
        self._ventana_s = ventana_s
        self._reloj = reloj
        self._intentos: dict[str, deque[float]] = {}
        self._cerrojo = threading.Lock()

    def intentar(self, clave: str) -> int | None:
        """Registra una consulta. Devuelve ``None`` si pasa o los segundos que debe esperar."""
        ahora = self._reloj()
        with self._cerrojo:
            if len(self._intentos) >= MAX_CLAVES:
                self._purgar(ahora)
            marcas = self._intentos.setdefault(clave, deque())
            while marcas and ahora - marcas[0] >= self._ventana_s:
                marcas.popleft()
            if len(marcas) >= self._maximo:
                return max(1, math.ceil(self._ventana_s - (ahora - marcas[0])))
            marcas.append(ahora)
            return None

    def _purgar(self, ahora: float) -> None:
        """Descarta las claves sin consultas recientes para que la memoria no crezca sin tope."""
        vigentes = {
            c: m for c, m in self._intentos.items() if m and ahora - m[-1] < self._ventana_s
        }
        self._intentos = vigentes
