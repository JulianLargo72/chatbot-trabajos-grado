"""Los errores 500 conservan las cabeceras CORS para que el navegador lea el mensaje."""

from fastapi.testclient import TestClient

from app.main import create_app

ORIGEN = "http://localhost:3000"


def test_error_500_incluye_cabecera_cors() -> None:
    app = create_app()

    @app.get("/falla")
    def _falla() -> None:
        raise RuntimeError("detalle interno")

    with TestClient(app, raise_server_exceptions=False) as cliente:
        r = cliente.get("/falla", headers={"Origin": ORIGEN})

    assert r.status_code == 500
    assert r.json() == {"detail": "Error interno del servidor"}
    assert r.headers["access-control-allow-origin"] == ORIGEN
