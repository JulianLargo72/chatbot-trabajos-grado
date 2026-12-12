"""Pruebas de GET /health (F1)."""


def test_health_responde_ok(client) -> None:
    respuesta = client.get("/health")
    assert respuesta.status_code == 200
    datos = respuesta.json()
    assert datos["estado"] == "ok"
    assert datos["modelo_llm"] == "gemini-3.5-flash-lite"
    assert datos["clave_gemini_configurada"] is True
    assert datos["indice_existe"] is False


def test_health_no_expone_la_clave(client) -> None:
    assert "clave-de-prueba" not in client.get("/health").text


def test_documentacion_swagger_disponible(client) -> None:
    assert client.get("/docs").status_code == 200
    assert "/health" in client.get("/openapi.json").json()["paths"]


def test_health_no_crea_el_indice_ni_lo_da_por_existente_si_esta_vacio(client, settings) -> None:
    # Un chat sobre un índice vacío abre (y crea) la colección, pero no hay vectores.
    assert client.post("/api/chat", json={"pregunta": "extension del resumen"}).status_code == 503
    assert client.get("/health").json()["indice_existe"] is False


def test_health_no_crea_el_directorio(settings, monkeypatch) -> None:
    from fastapi.testclient import TestClient

    from app.api import deps
    from app.core.config import obtener_configuracion
    from app.main import app

    # sin precalentamiento: abrir el índice vacío en el arranque sí crea el directorio
    monkeypatch.setattr(deps, "obtener_servicio_chat", lambda _settings: None)
    app.dependency_overrides[obtener_configuracion] = lambda: settings
    try:
        with TestClient(app) as cliente:
            cliente.get("/health")
    finally:
        app.dependency_overrides.clear()
    assert not settings.chroma_dir.exists()


def test_health_indice_con_vectores(client, settings) -> None:
    from llama_index.core.schema import TextNode

    from app.rag.index_store import agregar_nodos, obtener_coleccion
    from tests.fakes import EmbeddingFalso

    agregar_nodos(obtener_coleccion(settings), [TextNode(text="resumen")], EmbeddingFalso())
    assert client.get("/health").json()["indice_existe"] is True
