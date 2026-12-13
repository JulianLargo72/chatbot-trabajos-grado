"""Calificaciones de respuestas y su consulta administrativa (HU14)."""

import logging
import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, obtener_configuracion
from app.core.logging import configurar_logging
from app.main import app
from app.schemas.calificacion import CalificacionRequest
from app.services.calificaciones import AlmacenCalificaciones, ocultar_datos_personales

CLAVE = "clave-admin-de-prueba"
ADMIN = {"X-Admin-Key": CLAVE}


def _cuerpo(**cambios: object) -> dict[str, object]:
    base: dict[str, object] = {
        "pregunta": "¿Cuál es la extensión máxima del resumen?",
        "respuesta": "El resumen tiene un máximo de 300 palabras.",
        "fuentes": [
            {"documento": "formato.pdf", "nombre": "Formato", "pagina": "1", "puntaje": 0.7}
        ],
        "tipo": "respondida",
        "util": True,
    }
    return base | cambios


@pytest.fixture
def ajustes(tmp_path: Path) -> Settings:
    return Settings(
        _env_file=None,
        google_api_key="x",
        admin_api_key=CLAVE,
        chroma_dir=tmp_path / "chroma",
        corpus_dir=tmp_path / "corpus",
        calificaciones_db=tmp_path / "datos" / "calificaciones.sqlite3",
    )


@pytest.fixture
def cliente(ajustes: Settings):
    app.dependency_overrides[obtener_configuracion] = lambda: ajustes
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def _como_admin(ajustes: Settings, **cambios: object):
    app.dependency_overrides[obtener_configuracion] = lambda: ajustes.model_copy(update=cambios)


def test_calificar_guarda_y_el_administrador_la_lee(cliente: TestClient) -> None:
    assert cliente.post("/api/feedback", json=_cuerpo()).status_code == 204
    assert (
        cliente.post("/api/feedback", json=_cuerpo(util=False, tipo="sin_informacion")).status_code
        == 204
    )

    r = cliente.get("/api/admin/calificaciones", headers=ADMIN)

    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-store"
    datos = r.json()
    assert datos["resumen"] == {"total": 2, "utiles": 1, "no_utiles": 1}
    # las más recientes primero
    assert [c["util"] for c in datos["calificaciones"]] == [False, True]
    assert datos["calificaciones"][1]["fuentes"][0]["nombre"] == "Formato"
    assert datos["calificaciones"][1]["creada_en"].endswith("+00:00")


def test_la_pregunta_se_guarda_sin_espacios_sobrantes(cliente: TestClient) -> None:
    cliente.post("/api/feedback", json=_cuerpo(pregunta="  hola   mundo  "))
    lista = cliente.get("/api/admin/calificaciones", headers=ADMIN).json()
    assert lista["calificaciones"][0]["pregunta"] == "hola mundo"


@pytest.mark.parametrize(
    "cambios",
    [
        {"pregunta": "ab"},
        {"pregunta": "x" * 1001},
        {"respuesta": ""},
        {"respuesta": "x" * 8001},
        {"tipo": "otra"},
        {"util": "tal vez"},
        {"fuentes": [{"documento": "a", "nombre": "b", "pagina": "1", "puntaje": 7}]},
        {"fuentes": [{"documento": "a" * 201, "nombre": "b", "pagina": "1", "puntaje": 0.5}]},
        {"fuentes": [{"documento": "a", "nombre": "b", "pagina": "1", "puntaje": 0.5}] * 11},
        {"campo_extra": "no permitido"},
    ],
)
def test_datos_invalidos_responden_422(cliente: TestClient, cambios: dict[str, object]) -> None:
    assert cliente.post("/api/feedback", json=_cuerpo(**cambios)).status_code == 422


def test_texto_con_sql_se_guarda_como_texto(cliente: TestClient) -> None:
    peligro = "'); DROP TABLE calificaciones; --"
    assert cliente.post("/api/feedback", json=_cuerpo(pregunta=peligro)).status_code == 204
    lista = cliente.get("/api/admin/calificaciones", headers=ADMIN).json()
    assert lista["calificaciones"][0]["pregunta"] == peligro


def test_limite_de_calificaciones_por_ip(ajustes: Settings, cliente: TestClient) -> None:
    _como_admin(ajustes, limite_calificaciones_por_minuto=2)
    codigos = [cliente.post("/api/feedback", json=_cuerpo()).status_code for _ in range(3)]
    assert codigos == [204, 204, 429]
    r = cliente.post("/api/feedback", json=_cuerpo())
    assert int(r.headers["retry-after"]) >= 1


def test_listar_exige_la_clave(cliente: TestClient) -> None:
    assert cliente.get("/api/admin/calificaciones").status_code == 401
    assert (
        cliente.get("/api/admin/calificaciones", headers={"X-Admin-Key": "mala"}).status_code == 401
    )


def test_listar_sin_clave_configurada_responde_503(ajustes: Settings, cliente: TestClient) -> None:
    _como_admin(ajustes, admin_api_key=None)
    assert cliente.get("/api/admin/calificaciones", headers=ADMIN).status_code == 503


def test_paginacion_y_topes(cliente: TestClient) -> None:
    for i in range(5):
        cliente.post("/api/feedback", json=_cuerpo(pregunta=f"pregunta número {i}"))
    pagina = cliente.get(
        "/api/admin/calificaciones?limite=2&desplazamiento=2", headers=ADMIN
    ).json()
    assert [c["pregunta"] for c in pagina["calificaciones"]] == [
        "pregunta número 2",
        "pregunta número 1",
    ]
    assert pagina["resumen"]["total"] == 5
    for consulta in ("limite=0", "limite=101", "desplazamiento=-1", "limite=abc"):
        r = cliente.get(f"/api/admin/calificaciones?{consulta}", headers=ADMIN)
        assert r.status_code == 422, consulta


def test_la_clave_correcta_nunca_se_bloquea_por_intentos_ajenos(
    ajustes: Settings, cliente: TestClient
) -> None:
    _como_admin(ajustes, limite_admin_fallos_por_minuto=5)
    codigos = [
        cliente.get(
            "/api/admin/calificaciones",
            headers={"X-Admin-Key": f"intento-{i}", "X-Forwarded-For": f"10.0.0.{i}"},
        ).status_code
        for i in range(7)
    ]
    assert codigos == [401] * 5 + [429] * 2
    # el tope solo frena a las incorrectas: nadie deja fuera al administrador inundando de intentos
    assert cliente.get("/api/admin/calificaciones", headers=ADMIN).status_code == 200


def test_el_almacen_descarta_las_mas_antiguas(tmp_path: Path) -> None:
    almacen = AlmacenCalificaciones(tmp_path / "c.sqlite3", max_filas=3)
    for i in range(5):
        almacen.guardar(CalificacionRequest(**_cuerpo(pregunta=f"pregunta número {i}")))
    lista = almacen.listar(10)
    assert lista.resumen.total == 3
    assert [c.pregunta for c in lista.calificaciones] == [
        "pregunta número 4",
        "pregunta número 3",
        "pregunta número 2",
    ]


def test_no_se_guarda_ningun_dato_del_cliente(tmp_path: Path) -> None:
    almacen = AlmacenCalificaciones(tmp_path / "c.sqlite3")
    almacen.guardar(CalificacionRequest(**_cuerpo()))
    with sqlite3.connect(tmp_path / "c.sqlite3") as conexion:
        columnas = [f[1] for f in conexion.execute("PRAGMA table_info(calificaciones)")]
    assert columnas == ["id", "creada_en", "pregunta", "respuesta", "fuentes", "tipo", "util"]


def test_si_el_disco_falla_responde_503_sin_detalles(ajustes: Settings, tmp_path: Path) -> None:
    bloqueo = tmp_path / "archivo"
    bloqueo.write_text("no es una carpeta")
    ajustes = ajustes.model_copy(update={"calificaciones_db": bloqueo / "c.sqlite3"})
    app.dependency_overrides[obtener_configuracion] = lambda: ajustes
    with TestClient(app) as c:
        r = c.post("/api/feedback", json=_cuerpo())
    app.dependency_overrides.clear()
    assert r.status_code == 503
    assert str(bloqueo) not in r.text


def test_los_logs_ocultan_las_claves(capsys: pytest.CaptureFixture[str]) -> None:
    secreto = "valor-secreto-largo-1234"
    configurar_logging("INFO", json_format=True, secretos=[secreto, "corto"])
    try:
        logging.getLogger("prueba").error(
            "falló con %s",
            "AIzaSyA-clave_falsa_de_prueba_0123456789",
            extra={"error": f"url?key={secreto}", "otro": "corto"},
        )
        salida = capsys.readouterr().out
    finally:
        configurar_logging("INFO", json_format=True)
    assert "AIzaSy" not in salida
    assert secreto not in salida
    assert "[oculto]" in salida
    # un valor demasiado corto no se oculta: taparía texto corriente
    assert '"otro": "corto"' in salida


def test_error_de_sqlite_al_guardar_o_leer_responde_503(
    cliente: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def falla(*_args: object, **_kwargs: object) -> None:
        raise sqlite3.OperationalError("disco lleno: /srv/data/secreto")

    monkeypatch.setattr(AlmacenCalificaciones, "guardar", falla)
    monkeypatch.setattr(AlmacenCalificaciones, "listar", falla)
    guardar = cliente.post("/api/feedback", json=_cuerpo())
    listar = cliente.get("/api/admin/calificaciones", headers=ADMIN)
    assert guardar.status_code == listar.status_code == 503
    assert "secreto" not in guardar.text + listar.text


@pytest.mark.parametrize(
    ("entrada", "esperado"),
    [
        ("escríbeme a ana.perez@correo.com ya", "escríbeme a [correo] ya"),
        ("mi cédula es 1020304050", "mi cédula es [número]"),
        ("llámame al 300 123 4567", "llámame al [número]"),
        ("+57 (300) 123-4567", "[número]"),
        ("el resumen tiene 300 palabras", "el resumen tiene 300 palabras"),
        ("ver páginas 12 a 15 del 2026", "ver páginas 12 a 15 del 2026"),
        ("entrega el 12-12-2026", "entrega el 12-12-2026"),
    ],
)
def test_se_tapan_los_datos_personales_antes_de_guardar(entrada: str, esperado: str) -> None:
    assert ocultar_datos_personales(entrada) == esperado


def test_lo_que_se_guarda_ya_no_trae_datos_personales(tmp_path: Path) -> None:
    almacen = AlmacenCalificaciones(tmp_path / "c.sqlite3")
    almacen.guardar(
        CalificacionRequest(
            **_cuerpo(
                pregunta="soy ana@x.com, cédula 1020304050", respuesta="te escribo a ana@x.com"
            )
        )
    )
    guardada = almacen.listar(1).calificaciones[0]
    assert guardada.pregunta == "soy [correo], cédula [número]"
    assert guardada.respuesta == "te escribo a [correo]"


def test_el_tope_global_del_chat_frena_aunque_cada_peticion_traiga_otra_ip(
    ajustes: Settings, cliente: TestClient
) -> None:
    _como_admin(ajustes, limite_chat_por_minuto=1000, limite_chat_global_por_minuto=3)
    codigos = [
        cliente.post(
            "/api/chat",
            json={"pregunta": "¿cuánto mide el resumen?"},
            headers={"X-Forwarded-For": f"10.1.1.{i}"},
        ).status_code
        for i in range(5)
    ]
    # Las tres primeras pasan el límite (sin índice en la prueba responden 503); la 4.ª y la 5.ª no
    assert codigos == [503, 503, 503, 429, 429]


def test_una_clave_corta_de_administrador_avisa_al_arrancar(
    ajustes: Settings, caplog: pytest.LogCaptureFixture
) -> None:
    app.dependency_overrides[obtener_configuracion] = lambda: ajustes
    with caplog.at_level(logging.WARNING), TestClient(app):
        pass
    app.dependency_overrides.clear()
    assert any("menos de 32 caracteres" in r.getMessage() for r in caplog.records)
