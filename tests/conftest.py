"""Fixtures compartidas. Las pruebas nunca leen el .env real ni usan la red."""

import pytest

from app.core.config import Settings, obtener_configuracion


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(
        _env_file=None,
        google_api_key="clave-de-prueba",
        chroma_dir=tmp_path / "chroma",
        corpus_dir=tmp_path / "corpus",
    )


@pytest.fixture
def client(settings):
    from fastapi.testclient import TestClient

    from app.main import app

    app.dependency_overrides[obtener_configuracion] = lambda: settings
    with TestClient(app) as cliente:
        yield cliente
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def _sin_servicio_de_chat_cacheado():
    # el arranque precalienta el servicio global: que no pase de una prueba a otra
    from app.api import deps

    deps.invalidar_servicio_chat()
    deps.reiniciar_limitadores()
    deps.reiniciar_almacen_calificaciones()
    yield
    deps.invalidar_servicio_chat()
    deps.reiniciar_limitadores()
    deps.reiniciar_almacen_calificaciones()
