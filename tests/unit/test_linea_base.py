"""Comparación del chatbot con Gemini sin recuperación (HU15), con modelos simulados."""

import json
from pathlib import Path

import pytest
from google.genai import errors

from app import cli
from app.core.config import Settings
from app.rag.retriever import crear_recuperador
from app.services.chat import ChatService
from app.services.evaluation import Banco
from app.services.ingestion import ingestar
from app.services.linea_base import comparar, guardar_reporte, resumen_markdown, resumir
from tests.fakes import EmbeddingFalso, LLMFalso
from tests.pdf_utils import crear_pdf


def generador(texto: str = "Otra cosa", error: Exception | None = None, truncada: bool = False):
    """Gemini sin RAG simulado; guarda las preguntas que recibe."""
    recibidas: list[str] = []

    def generar(pregunta: str) -> tuple[str, bool]:
        recibidas.append(pregunta)
        if error:
            raise error
        return texto, truncada

    generar.recibidas = recibidas  # type: ignore[attr-defined]
    return generar


BANCO = Banco.model_validate(
    {
        "version": "t",
        "documentos": {"proyecto": "formato.pdf"},
        "preguntas": [
            {
                "id": "D01",
                "categoria": "A",
                "pregunta": "extension maxima del resumen",
                "respuesta_esperada": "300 palabras",
                "documentos": ["proyecto"],
            },
            {
                "id": "D02",
                "categoria": "A",
                "pregunta": "cuantas palabras tiene el resumen",
                "respuesta_esperada": "300 palabras",
                "documentos": ["proyecto"],
            },
            {"id": "S01", "categoria": "B", "pregunta": "fecha", "respuesta_esperada": "-"},
        ],
    }
)


@pytest.fixture
def entorno(tmp_path: Path):
    corpus = tmp_path / "corpus"
    corpus.mkdir()
    crear_pdf(corpus / "formato.pdf", [["El resumen tiene una extension maxima de 300 palabras"]])
    settings = Settings(
        _env_file=None,
        corpus_dir=corpus,
        chroma_dir=tmp_path / "chroma",
        gemini_embedding_model="falso",
        similarity_threshold=0.2,
        google_api_key="x",
    )
    modelo = EmbeddingFalso()
    ingestar(settings, lambda _s: modelo)
    chatbot_llm = LLMFalso(respuesta="300 palabras (Formato de proyecto de grado, p. 1).")
    servicio = ChatService(crear_recuperador(settings, modelo), chatbot_llm)
    return servicio, settings, tmp_path, modelo


def test_aplica_las_preguntas_de_la_categoria_a_a_los_dos_sistemas(entorno) -> None:
    servicio, settings, _, _ = entorno
    rep = comparar(BANCO, servicio, generador("Depende de la universidad."), settings)
    assert [r.id for r in rep.resultados] == ["D01", "D02"]
    primero = rep.resultados[0]
    assert primero.chatbot.tipo == "respondida" and primero.chatbot.fuentes
    assert primero.gemini.respuesta == "Depende de la universidad."
    assert primero.gemini.fuentes == [] and primero.gemini.tipo is None
    assert primero.respuesta_esperada == "300 palabras"


def test_gemini_sin_rag_recibe_solo_la_pregunta(entorno) -> None:
    servicio, settings, _, _ = entorno
    gemini = generador()
    comparar(BANCO, servicio, gemini, settings)
    assert gemini.recibidas == ["extension maxima del resumen", "cuantas palabras tiene el resumen"]


def test_un_error_de_un_sistema_no_detiene_la_comparacion(entorno) -> None:
    servicio, settings, _, _ = entorno
    rep = comparar(BANCO, servicio, generador(error=TimeoutError("lento")), settings)
    assert len(rep.resultados) == 2
    assert all(r.gemini.error and "TimeoutError" in r.gemini.error for r in rep.resultados)
    assert all(r.chatbot.error is None for r in rep.resultados)


def test_una_respuesta_truncada_se_conserva_y_se_marca(entorno) -> None:
    servicio, settings, tmp, _ = entorno
    rep = comparar(BANCO, servicio, generador("Texto largo cortado", truncada=True), settings)
    assert rep.resultados[0].gemini.respuesta == "Texto largo cortado"
    assert rep.resultados[0].gemini.truncada and not rep.resultados[0].chatbot.truncada
    _, ruta_md = guardar_reporte(rep, tmp / "r")
    assert "cortada por el límite de tokens" in ruta_md.read_text(encoding="utf-8")


def test_ante_un_429_espera_y_reintenta(entorno) -> None:
    servicio, settings, _, _ = entorno
    intentos = {"n": 0}

    def generar(pregunta: str) -> tuple[str, bool]:
        intentos["n"] += 1
        if intentos["n"] <= 2:
            raise errors.ClientError(429, {"error": {"code": 429, "status": "RESOURCE_EXHAUSTED"}})
        return "ya respondió", False

    rep = comparar(BANCO, servicio, generar, settings, espera_cuota=0)
    assert rep.resultados[0].gemini.respuesta == "ya respondió"
    assert rep.resultados[0].gemini.error is None


def test_si_la_cuota_no_se_recupera_queda_el_error(entorno) -> None:
    servicio, settings, _, _ = entorno
    cuota = errors.ClientError(429, {"error": {"code": 429, "status": "RESOURCE_EXHAUSTED"}})
    rep = comparar(BANCO, servicio, generador(error=cuota), settings, espera_cuota=0)
    assert rep.resultados[0].gemini.error and "429" in rep.resultados[0].gemini.error


def test_error_del_chatbot_queda_registrado(entorno) -> None:
    servicio, settings, _, _ = entorno
    servicio._llm.error = "caído"
    rep = comparar(BANCO, servicio, generador(), settings)
    assert all(r.chatbot.error and r.chatbot.respuesta == "" for r in rep.resultados)


def test_reporte_lado_a_lado_con_casillas_sin_clasificar(entorno) -> None:
    servicio, settings, tmp, _ = entorno
    rep = comparar(BANCO, servicio, generador("Otra cosa"), settings)
    ruta_json, ruta_md = guardar_reporte(rep, tmp / "r")
    texto = ruta_md.read_text(encoding="utf-8")
    assert "## D01 — extension maxima del resumen" in texto
    assert "Chatbot (con recuperación)" in texto and "Gemini sin recuperación" in texto
    assert "Correcta: [ ] · Sustentada en el corpus: [ ]" in texto
    datos = json.loads(ruta_json.read_text(encoding="utf-8"))
    assert datos["resultados"][0]["clasificacion"]["gemini"] == {
        "correcta": None,
        "sustentada": None,
    }
    assert datos["configuracion"]["preguntas"] == 2


def test_porcentajes_a_partir_de_la_clasificacion() -> None:
    def fila(c: dict) -> dict:
        return {"clasificacion": c}

    sin = {"correcta": None, "sustentada": None}
    reporte = {
        "resultados": [
            fila({"chatbot": {"correcta": True, "sustentada": True}, "gemini": sin}),
            fila({"chatbot": {"correcta": True, "sustentada": True}, "gemini": sin}),
            fila({"chatbot": {"correcta": False, "sustentada": True}, "gemini": sin}),
            fila({"chatbot": {"correcta": True, "sustentada": False}, "gemini": sin}),
        ]
    }
    resumen = resumir(reporte)
    assert resumen["chatbot"]["correcta"] == {
        "si": 3,
        "clasificadas": 4,
        "pendientes": 0,
        "porcentaje": 75.0,
    }
    assert resumen["chatbot"]["sustentada"]["porcentaje"] == 75.0
    assert resumen["chatbot"]["sustentada"]["porcentaje_no_sustentadas"] == 25.0
    assert resumen["gemini"]["correcta"]["porcentaje"] is None
    assert resumen["gemini"]["correcta"]["pendientes"] == 4
    md = resumen_markdown(resumen, 4)
    assert "75,0 %" in md and "25,0 %" in md and "sin clasificar" in md


def _cli_con_fakes(monkeypatch, settings, modelo) -> None:
    monkeypatch.setattr(cli, "obtener_configuracion", lambda: settings)
    monkeypatch.setattr("app.rag.models.crear_modelo_embeddings", lambda _s: modelo)
    monkeypatch.setattr("app.rag.models.crear_llm", lambda _s: LLMFalso(respuesta="300 palabras"))
    monkeypatch.setattr(
        "app.services.linea_base.crear_generador_sin_rag", lambda _s: generador("300 palabras")
    )


def test_cli_linea_base_y_resumen(entorno, monkeypatch, capsys) -> None:
    _, settings, tmp, modelo = entorno
    _cli_con_fakes(monkeypatch, settings, modelo)
    banco = tmp / "banco.json"
    banco.write_text(BANCO.model_dump_json(), encoding="utf-8")
    salida = tmp / "reportes"
    assert cli.main(["linea-base", "--banco", str(banco), "--salida", str(salida)]) == 0
    assert "2 preguntas comparadas; respuestas con error: 0" in capsys.readouterr().out
    reporte = next(salida.glob("linea_base_*.json"))

    datos = json.loads(reporte.read_text(encoding="utf-8"))
    for r in datos["resultados"]:
        r["clasificacion"] = {
            "chatbot": {"correcta": True, "sustentada": True},
            "gemini": {"correcta": True, "sustentada": False},
        }
    reporte.write_text(json.dumps(datos), encoding="utf-8")
    assert cli.main(["linea-base-resumen", str(reporte)]) == 0
    salida_resumen = capsys.readouterr().out
    assert "100,0 %" in salida_resumen and "0,0 %" in salida_resumen
    assert reporte.with_name(reporte.stem + "_resumen.md").exists()


def test_cli_linea_base_con_errores_devuelve_1(entorno, monkeypatch) -> None:
    _, settings, tmp, modelo = entorno
    monkeypatch.setattr(cli, "obtener_configuracion", lambda: settings)
    monkeypatch.setattr("app.rag.models.crear_modelo_embeddings", lambda _s: modelo)
    monkeypatch.setattr("app.rag.models.crear_llm", lambda _s: LLMFalso())
    monkeypatch.setattr(
        "app.services.linea_base.crear_generador_sin_rag",
        lambda _s: generador(error=TimeoutError("caído")),
    )
    banco = tmp / "banco.json"
    banco.write_text(BANCO.model_dump_json(), encoding="utf-8")
    assert cli.main(["linea-base", "--banco", str(banco), "--salida", str(tmp / "r")]) == 1
