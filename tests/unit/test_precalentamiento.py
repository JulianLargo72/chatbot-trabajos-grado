"""El lifespan precalienta el servicio de chat sin que el arranque dependa de ello."""

import pytest
from fastapi.testclient import TestClient

from app.api import deps
from app.core.config import obtener_configuracion
from app.main import app
from app.services import chat as servicio_chat


@pytest.fixture(autouse=True)
def _estado_limpio():
    deps.invalidar_servicio_chat()
    yield
    app.dependency_overrides.clear()
    deps.invalidar_servicio_chat()


def test_el_servicio_queda_creado_al_arrancar(settings, monkeypatch) -> None:
    creados = []
    falso = object()
    monkeypatch.setattr(servicio_chat, "crear_servicio_chat", lambda s: creados.append(s) or falso)
    app.dependency_overrides[obtener_configuracion] = lambda: settings
    with TestClient(app):
        assert deps._servicio_chat is falso  # sin haber hecho ninguna consulta
    assert creados == [settings]


def test_sin_indice_arranca_y_responde_503(settings, caplog) -> None:
    app.dependency_overrides[obtener_configuracion] = lambda: settings
    with caplog.at_level("WARNING"), TestClient(app) as cliente:
        assert cliente.get("/health").json()["indice_existe"] is False
        r = cliente.post("/api/chat", json={"pregunta": "¿Qué es el resumen?"})
    assert "No se pudo precalentar" in caplog.text
    assert r.status_code == 503
    assert r.json()["detail"] == deps.MENSAJE_SERVICIO_NO_DISPONIBLE
