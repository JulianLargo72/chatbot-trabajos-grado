"""Prueba de carga (HU17) contra un servidor simulado con httpx."""

import asyncio
import json
from pathlib import Path

import httpx

from app import cli
from app.services.carga import ResultadoConsulta, ejecutar_carga, guardar_reporte, resumir

PREGUNTAS = [(f"D{i:02d}", f"pregunta {i}") for i in range(1, 11)]


def _servidor(estado_chat: int = 200, simultaneas: list[int] | None = None):
    activas = {"n": 0}

    async def manejar(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/health":
            return httpx.Response(200, json={"estado": "ok"})
        activas["n"] += 1
        if simultaneas is not None:
            simultaneas.append(activas["n"])
        await asyncio.sleep(0.05)  # mientras duerme, las demás ya entraron
        activas["n"] -= 1
        if estado_chat != 200:
            return httpx.Response(estado_chat, json={"detail": "x"})
        return httpx.Response(200, json={"respuesta": "ok", "fuentes": [], "tipo": "respondida"})

    return httpx.MockTransport(manejar)


def test_envia_las_diez_consultas_a_la_vez_y_todas_responden() -> None:
    simultaneas: list[int] = []
    rep = asyncio.run(
        ejecutar_carga(
            "https://api.test/", PREGUNTAS, transporte=_servidor(simultaneas=simultaneas)
        )
    )
    assert rep.url == "https://api.test"
    assert rep.concurrencia == 10
    assert max(simultaneas) == 10  # las diez estuvieron en curso al mismo tiempo
    assert rep.resumen["correctas"] == 10 and rep.resumen["todas_sin_errores"] is True
    assert rep.resumen["tiempo_promedio_ms"] >= 50
    assert {r.tipo for r in rep.resultados} == {"respondida"}


def test_los_errores_http_se_cuentan() -> None:
    rep = asyncio.run(ejecutar_carga("https://api.test", PREGUNTAS, transporte=_servidor(503)))
    assert rep.resumen["con_error"] == 10 and rep.resumen["todas_sin_errores"] is False
    assert rep.resumen["tiempo_promedio_ms"] is None
    assert rep.resultados[0].error == "HTTP 503"


def test_un_fallo_de_red_se_registra_sin_romper_la_prueba() -> None:
    def cae(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("sin red")

    rep = asyncio.run(
        ejecutar_carga("https://api.test", PREGUNTAS[:2], transporte=httpx.MockTransport(cae))
    )
    assert rep.resumen["con_error"] == 2
    assert rep.resultados[0].estado is None and rep.resultados[0].error == "ConnectError"


def test_resumen_con_tiempos() -> None:
    resultados = [
        ResultadoConsulta(str(i), "p", 200, "respondida", ms)
        for i, ms in enumerate((100, 200, 600))
    ]
    r = resumir(resultados)
    assert r["tiempo_promedio_ms"] == 300 and r["tiempo_mediana_ms"] == 200
    assert r["tiempo_maximo_ms"] == 600
    assert resumir([])["todas_sin_errores"] is False


def test_reporte(tmp_path: Path) -> None:
    rep = asyncio.run(ejecutar_carga("https://api.test", PREGUNTAS, transporte=_servidor()))
    ruta_json, ruta_md = guardar_reporte(rep, tmp_path)
    texto = ruta_md.read_text(encoding="utf-8")
    assert "Con 10 consultas simultáneas se respondieron todas sin errores" in texto
    assert "| Promedio |" in texto
    assert json.loads(ruta_json.read_text(encoding="utf-8"))["concurrencia"] == 10


def test_cli_carga(monkeypatch, tmp_path: Path, capsys) -> None:
    banco = tmp_path / "banco.json"
    banco.write_text(
        json.dumps(
            {
                "version": "t",
                "documentos": {"p": "f.pdf"},
                "preguntas": [
                    {
                        "id": f"D{i:02d}",
                        "categoria": "A",
                        "pregunta": f"pregunta {i}",
                        "respuesta_esperada": "x",
                        "documentos": ["p"],
                    }
                    for i in range(1, 4)
                ],
            }
        ),
        encoding="utf-8",
    )
    real = ejecutar_carga

    async def con_servidor_simulado(url, preguntas, transporte=None):
        return await real(url, preguntas, transporte=_servidor())

    monkeypatch.setattr("app.services.carga.ejecutar_carga", con_servidor_simulado)
    argumentos = [
        "carga",
        "--url",
        "https://api.test",
        "--banco",
        str(banco),
        "--salida",
        str(tmp_path / "r"),
    ]
    assert cli.main([*argumentos, "--concurrencia", "3"]) == 0
    assert "3 de 3 correctas" in capsys.readouterr().out
    assert list((tmp_path / "r").glob("carga_*.md"))
    # pide más preguntas de las que hay
    assert cli.main([*argumentos, "--concurrencia", "10"]) == 1
