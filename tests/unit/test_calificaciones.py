"""Calificaciones de respuestas y su consulta administrativa (HU14)."""

import json
import logging
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.api import deps
from app.core.config import Settings, obtener_configuracion
from app.core.logging import configurar_logging
from app.main import app
from app.schemas.calificacion import CalificacionRequest
from app.services.calificaciones import AlmacenCalificaciones, ocultar_datos_personales
from app.services.turso import ClienteTurso, TursoError
from tests.fakes import TursoFalso

CLAVE = "clave-admin-de-prueba"
URL_TURSO = "libsql://prueba-usuario.turso.io"
TOKEN_TURSO = "token-de-turso-de-prueba-0123456789"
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
        turso_database_url=URL_TURSO,
        turso_auth_token=TOKEN_TURSO,
    )


@pytest.fixture
def turso() -> TursoFalso:
    return TursoFalso()


def _almacen(turso: TursoFalso, max_filas: int = 5000) -> AlmacenCalificaciones:
    return AlmacenCalificaciones(
        ClienteTurso(URL_TURSO, TOKEN_TURSO, transporte=turso.transporte), max_filas
    )


@pytest.fixture
def cliente(ajustes: Settings, turso: TursoFalso):
    app.dependency_overrides[obtener_configuracion] = lambda: ajustes
    almacen = _almacen(turso)
    app.dependency_overrides[deps.obtener_almacen_calificaciones] = lambda: almacen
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


def test_el_almacen_descarta_las_mas_antiguas(turso: TursoFalso) -> None:
    almacen = _almacen(turso, max_filas=3)
    for i in range(5):
        almacen.guardar(CalificacionRequest(**_cuerpo(pregunta=f"pregunta número {i}")))
    lista = almacen.listar(10)
    assert lista.resumen.total == 3
    assert [c.pregunta for c in lista.calificaciones] == [
        "pregunta número 4",
        "pregunta número 3",
        "pregunta número 2",
    ]


def test_no_se_guarda_ningun_dato_del_cliente(turso: TursoFalso) -> None:
    _almacen(turso).guardar(CalificacionRequest(**_cuerpo()))
    insertar = next(
        s["stmt"]
        for p in turso.peticiones
        for s in json.loads(p.content)["requests"]
        if s["type"] == "execute" and s["stmt"]["sql"].startswith("INSERT")
    )
    assert "(creada_en, pregunta, respuesta, fuentes, tipo, util)" in insertar["sql"]
    assert len(insertar["args"]) == 6


def test_los_valores_viajan_como_argumentos_y_no_dentro_del_sql(
    cliente: TestClient, turso: TursoFalso
) -> None:
    peligro = "'); DROP TABLE calificaciones; --"
    cliente.post("/api/feedback", json=_cuerpo(pregunta=peligro))
    sentencias = [
        s["stmt"]
        for p in turso.peticiones
        for s in json.loads(p.content)["requests"]
        if s["type"] == "execute"
    ]
    assert all("DROP" not in s["sql"] for s in sentencias)
    assert any(a.get("value") == peligro for s in sentencias for a in s["args"])


def test_la_tabla_se_crea_en_la_primera_operacion_y_no_se_repite(turso: TursoFalso) -> None:
    almacen = _almacen(turso)
    almacen.guardar(CalificacionRequest(**_cuerpo()))
    almacen.guardar(CalificacionRequest(**_cuerpo()))
    sql_por_peticion = [
        [s["stmt"]["sql"] for s in json.loads(p.content)["requests"] if s["type"] == "execute"]
        for p in turso.peticiones
    ]
    assert sql_por_peticion[0][0].lstrip().startswith("CREATE TABLE IF NOT EXISTS")
    assert not any("CREATE" in sql for sql in sql_por_peticion[1])


def test_el_cliente_consulta_por_https_con_el_token_en_la_cabecera(turso: TursoFalso) -> None:
    _almacen(turso).listar(10)
    peticion = turso.peticiones[0]
    assert str(peticion.url) == "https://prueba-usuario.turso.io/v2/pipeline"
    assert peticion.headers["authorization"] == f"Bearer {TOKEN_TURSO}"


@pytest.mark.parametrize("fallo", ["http", "sql"])
def test_si_turso_falla_el_error_no_filtra_detalles(turso: TursoFalso, fallo: str) -> None:
    if fallo == "http":
        turso.estado = 500
    else:
        turso.rechazar_sql = True
    with pytest.raises(TursoError) as error:
        _almacen(turso).guardar(CalificacionRequest(**_cuerpo()))
    assert "secreto" not in str(error.value)
    assert TOKEN_TURSO not in str(error.value)


def test_si_turso_no_responde_se_convierte_en_error_turso() -> None:
    def sin_red(_: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no hay red hacia prueba-usuario.turso.io")

    cliente = ClienteTurso(URL_TURSO, TOKEN_TURSO, transporte=httpx.MockTransport(sin_red))
    with pytest.raises(TursoError, match="ConnectError") as error:
        cliente.ejecutar([("SELECT 1", [])])
    assert error.value.__cause__ is None


@pytest.mark.parametrize(
    "respuesta",
    [
        {},
        {"results": []},
        {"results": [{"type": "ok", "response": {"result": {"rows": [[{"type": "blob"}]]}}}]},
    ],
)
def test_una_respuesta_inesperada_de_turso_es_un_error(respuesta: dict[str, object]) -> None:
    transporte = httpx.MockTransport(lambda _: httpx.Response(200, json=respuesta))
    cliente = ClienteTurso(URL_TURSO, TOKEN_TURSO, transporte=transporte)
    with pytest.raises(TursoError):
        cliente.ejecutar([("SELECT 1", [])])


def test_los_tipos_de_dato_van_y_vuelven_codificados() -> None:
    recibido: list[dict[str, object]] = []

    def responder(peticion: httpx.Request) -> httpx.Response:
        recibido.extend(json.loads(peticion.content)["requests"][0]["stmt"]["args"])
        fila = [
            {"type": "integer", "value": "7"},
            {"type": "float", "value": 1.5},
            {"type": "text", "value": "hola"},
            {"type": "null"},
        ]
        resultado = {"type": "ok", "response": {"type": "execute", "result": {"rows": [fila]}}}
        return httpx.Response(200, json={"results": [resultado]})

    cliente = ClienteTurso(URL_TURSO, TOKEN_TURSO, transporte=httpx.MockTransport(responder))
    filas = cliente.ejecutar([("SELECT ?", ["a", 3, True, 2.5, None])])
    assert recibido == [
        {"type": "text", "value": "a"},
        {"type": "integer", "value": "3"},
        {"type": "integer", "value": "1"},
        {"type": "float", "value": 2.5},
        {"type": "null"},
    ]
    assert filas == [[[7, 1.5, "hola", None]]]


def test_sin_turso_configurado_calificar_y_listar_responden_503(
    ajustes: Settings, caplog: pytest.LogCaptureFixture
) -> None:
    ajustes = ajustes.model_copy(update={"turso_database_url": None, "turso_auth_token": None})
    app.dependency_overrides[obtener_configuracion] = lambda: ajustes
    with caplog.at_level(logging.WARNING), TestClient(app) as c:
        guardar = c.post("/api/feedback", json=_cuerpo())
        listar = c.get("/api/admin/calificaciones", headers=ADMIN)
    app.dependency_overrides.clear()
    assert guardar.status_code == listar.status_code == 503
    assert any("Turso no está configurado" in r.getMessage() for r in caplog.records)


def test_si_turso_falla_responde_503_sin_detalles(ajustes: Settings, turso: TursoFalso) -> None:
    turso.estado = 500
    almacen = _almacen(turso)
    app.dependency_overrides[obtener_configuracion] = lambda: ajustes
    app.dependency_overrides[deps.obtener_almacen_calificaciones] = lambda: almacen
    with TestClient(app) as c:
        guardar = c.post("/api/feedback", json=_cuerpo())
        listar = c.get("/api/admin/calificaciones", headers=ADMIN)
    app.dependency_overrides.clear()
    assert guardar.status_code == listar.status_code == 503
    assert "secreto" not in guardar.text + listar.text
    assert TOKEN_TURSO not in guardar.text + listar.text


@pytest.mark.parametrize("url", ["http://x.turso.io", "ftp://x", "x.turso.io", "ws://x.turso.io"])
def test_la_url_de_turso_exige_una_conexion_cifrada(url: str) -> None:
    with pytest.raises(ValidationError, match="libsql:// o https://"):
        Settings(_env_file=None, turso_database_url=url)


@pytest.mark.parametrize("valor", ["", "   "])
def test_una_url_de_turso_vacia_es_sin_configurar(valor: str) -> None:
    assert Settings(_env_file=None, turso_database_url=valor).turso_database_url is None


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


def test_error_de_turso_al_guardar_o_leer_responde_503(
    cliente: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def falla(*_args: object, **_kwargs: object) -> None:
        raise TursoError("Turso respondió 500: /srv/data/secreto")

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


def test_lo_que_se_guarda_ya_no_trae_datos_personales(turso: TursoFalso) -> None:
    almacen = _almacen(turso)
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
