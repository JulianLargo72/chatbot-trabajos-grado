"""Cuota agotada de Gemini (429): 503 con Retry-After y mensaje propio (HU12)."""

import pytest
from fastapi.testclient import TestClient
from google.genai.errors import ClientError

from app.api import deps
from app.core.config import obtener_configuracion
from app.main import app
from app.services.chat import ChatService, CuotaAgotadaError
from tests.fakes import LLMFalso

MENSAJE = "Hay muchas consultas en este momento. Espera un minuto e intenta de nuevo."
PREGUNTA = {"pregunta": "extension del resumen"}


def _cuota() -> ClientError:
    return ClientError(429, {"error": {"code": 429, "status": "RESOURCE_EXHAUSTED"}})


class RecuperadorFalso:
    def __init__(self, error: Exception | None = None) -> None:
        self._error = error

    def recuperar(self, pregunta: str) -> list:
        if self._error:
            raise self._error
        return []

    def filtrar(self, fragmentos: list) -> list:
        return fragmentos


class LLMCuota(LLMFalso):
    def chat(self, messages, **kwargs):
        raise _cuota()


@pytest.fixture
def cliente_con():
    def _crear(servicio: ChatService) -> TestClient:
        app.dependency_overrides[deps.obtener_servicio_chat] = lambda: servicio
        app.dependency_overrides[obtener_configuracion] = obtener_configuracion
        return TestClient(app)

    yield _crear
    app.dependency_overrides.clear()


def test_cuota_en_la_generacion(cliente_con) -> None:
    r = cliente_con(ChatService(RecuperadorFalso(), LLMCuota())).post("/api/chat", json=PREGUNTA)
    assert r.status_code == 503
    assert r.headers["retry-after"] == "60"
    assert r.json()["detail"] == MENSAJE


def test_cuota_en_el_embedding_de_la_consulta(cliente_con) -> None:
    servicio = ChatService(RecuperadorFalso(_cuota()), LLMFalso())
    r = cliente_con(servicio).post("/api/chat", json=PREGUNTA)
    assert r.status_code == 503
    assert r.headers["retry-after"] == "60"
    assert r.json()["detail"] == MENSAJE


def test_cuota_envuelta_en_otra_excepcion() -> None:
    try:
        raise RuntimeError("envuelta") from _cuota()
    except RuntimeError as exc:
        servicio = ChatService(RecuperadorFalso(exc), LLMFalso())
    with pytest.raises(CuotaAgotadaError):
        servicio.responder("resumen")


def test_otro_error_sigue_siendo_503_sin_retry_after(cliente_con) -> None:
    servicio = ChatService(RecuperadorFalso(), LLMFalso(error="timeout"))
    r = cliente_con(servicio).post("/api/chat", json=PREGUNTA)
    assert r.status_code == 503
    assert "retry-after" not in r.headers
    assert r.json()["detail"] != MENSAJE


def test_error_4xx_que_no_es_cuota_no_cuenta_como_cuota() -> None:
    error = ClientError(400, {"error": {"code": 400, "status": "INVALID_ARGUMENT"}})
    servicio = ChatService(RecuperadorFalso(error), LLMFalso())
    with pytest.raises(Exception) as info:
        servicio.responder("resumen")
    assert not isinstance(info.value, CuotaAgotadaError)
