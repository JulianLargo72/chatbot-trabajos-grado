"""CORS: se aceptan las vistas previas de Vercel del proyecto y ningún otro origen parecido."""

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, obtener_configuracion
from app.main import crear_app

PREVIEW = "https://chatbot-trabajos-grado-frontend-abc123xy-juliancito2.vercel.app"
PREVIEW_DE_RAMA = "https://chatbot-trabajos-grado-frontend-git-fix-movil-juliancito2.vercel.app"


@pytest.fixture(autouse=True)
def _limpiar_cache():
    obtener_configuracion.cache_clear()
    yield
    obtener_configuracion.cache_clear()


def _preflight(origen: str) -> dict[str, str]:
    with TestClient(crear_app()) as cliente:
        r = cliente.options(
            "/api/chat",
            headers={
                "Origin": origen,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type",
            },
        )
    return {"estado": str(r.status_code), **{k.lower(): v for k, v in r.headers.items()}}


@pytest.mark.parametrize("origen", [PREVIEW, PREVIEW_DE_RAMA])
def test_acepta_las_vistas_previas_del_proyecto(origen: str) -> None:
    r = _preflight(origen)
    assert r["estado"] == "200"
    assert r["access-control-allow-origin"] == origen


@pytest.mark.parametrize(
    "origen",
    [
        "https://chatbot-trabajos-grado-frontend-abc-otrocuenta.vercel.app",
        "https://otro-proyecto-abc-juliancito2.vercel.app",
        "http://chatbot-trabajos-grado-frontend-abc-juliancito2.vercel.app",
        f"{PREVIEW}.evil.com",
        "https://evil.com",
    ],
)
def test_rechaza_origenes_parecidos(origen: str) -> None:
    r = _preflight(origen)
    assert "access-control-allow-origin" not in r


def test_la_regex_vacia_la_desactiva(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CORS_ORIGIN_REGEX", "")
    assert Settings().cors_origin_regex is None
    assert "access-control-allow-origin" not in _preflight(PREVIEW)


def test_los_origenes_fijos_siguen_funcionando() -> None:
    r = _preflight("http://localhost:3000")
    assert r["access-control-allow-origin"] == "http://localhost:3000"
