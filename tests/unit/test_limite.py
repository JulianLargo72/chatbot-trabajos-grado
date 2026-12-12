"""Límite de consultas por IP en /api/chat y cabecera Retry-After visible desde el navegador."""

from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app.api import deps
from app.core.config import Settings, obtener_configuracion
from app.core.limite import MAX_CLAVES, LimitadorPorClave
from app.main import app
from app.services.chat import ChatService
from tests.fakes import LLMFalso

PREGUNTA = {"pregunta": "extension del resumen"}


class RecuperadorVacio:
    def recuperar(self, pregunta: str) -> list:
        return []

    def filtrar(self, fragmentos: list) -> list:
        return fragmentos


class Reloj:
    def __init__(self) -> None:
        self.ahora = 1000.0

    def __call__(self) -> float:
        return self.ahora


def test_el_limitador_deja_pasar_hasta_el_maximo_y_luego_pide_esperar() -> None:
    reloj = Reloj()
    limitador = LimitadorPorClave(2, 60, reloj)
    assert limitador.intentar("a") is None
    reloj.ahora += 10
    assert limitador.intentar("a") is None
    reloj.ahora += 10
    assert limitador.intentar("a") == 40


def test_la_ventana_se_libera_con_el_tiempo() -> None:
    reloj = Reloj()
    limitador = LimitadorPorClave(1, 60, reloj)
    assert limitador.intentar("a") is None
    assert limitador.intentar("a") == 60
    reloj.ahora += 60
    assert limitador.intentar("a") is None


def test_cada_clave_tiene_su_propio_cupo() -> None:
    limitador = LimitadorPorClave(1, 60, Reloj())
    assert limitador.intentar("a") is None
    assert limitador.intentar("b") is None
    assert limitador.intentar("a") is not None


def test_la_memoria_no_crece_sin_tope() -> None:
    reloj = Reloj()
    limitador = LimitadorPorClave(1, 60, reloj)
    for i in range(MAX_CLAVES):
        limitador.intentar(f"ip-{i}")
    reloj.ahora += 61
    limitador.intentar("nueva")
    assert len(limitador._intentos) == 1


@pytest.fixture
def cliente():
    def _crear(limite: int) -> TestClient:
        settings = Settings(_env_file=None, google_api_key="x", limite_chat_por_minuto=limite)
        app.dependency_overrides[obtener_configuracion] = lambda: settings
        servicio = ChatService(RecuperadorVacio(), LLMFalso())
        app.dependency_overrides[deps.obtener_servicio_chat] = lambda: servicio
        return TestClient(app)

    yield _crear
    app.dependency_overrides.clear()


def test_la_consulta_que_excede_el_limite_recibe_429_con_retry_after(cliente) -> None:
    c = cliente(2)
    assert c.post("/api/chat", json=PREGUNTA).status_code == 200
    assert c.post("/api/chat", json=PREGUNTA).status_code == 200
    r = c.post("/api/chat", json=PREGUNTA)
    assert r.status_code == 429
    assert 1 <= int(r.headers["retry-after"]) <= 60
    assert "muchas consultas" in r.json()["detail"]


def test_las_ips_reenviadas_se_cuentan_por_separado(cliente) -> None:
    c = cliente(1)
    assert (
        c.post("/api/chat", json=PREGUNTA, headers={"X-Forwarded-For": "1.1.1.1"}).status_code
        == 200
    )
    assert (
        c.post(
            "/api/chat", json=PREGUNTA, headers={"X-Forwarded-For": "2.2.2.2, 10.0.0.1"}
        ).status_code
        == 200
    )
    assert (
        c.post("/api/chat", json=PREGUNTA, headers={"X-Forwarded-For": "1.1.1.1"}).status_code
        == 429
    )


def test_cero_desactiva_el_limite(cliente) -> None:
    c = cliente(0)
    assert all(c.post("/api/chat", json=PREGUNTA).status_code == 200 for _ in range(5))


def test_diez_consultas_simultaneas_de_una_ip_pasan_con_el_limite_por_defecto(cliente) -> None:
    c = cliente(Settings(_env_file=None, google_api_key="x").limite_chat_por_minuto)
    with ThreadPoolExecutor(max_workers=10) as pool:
        estados = list(
            pool.map(lambda _: c.post("/api/chat", json=PREGUNTA).status_code, range(10))
        )
    assert estados == [200] * 10


def test_el_navegador_puede_leer_retry_after() -> None:
    with TestClient(app) as c:
        r = c.get("/health", headers={"Origin": "http://localhost:3000"})
    assert "retry-after" in r.headers["access-control-expose-headers"].lower()
