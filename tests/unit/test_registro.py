"""Pruebas del registro de documentos del corpus (data/corpus/documentos.json)."""

import json
from pathlib import Path

import pytest

from app.rag.registro import (
    ARCHIVO_REGISTRO,
    RegistroCorpus,
    cargar_registro,
    nombre_por_defecto,
)

REGISTRO_REAL = Path(__file__).resolve().parents[2] / "data" / "corpus" / ARCHIVO_REGISTRO


def _escribir(carpeta: Path, contenido: object) -> None:
    texto = contenido if isinstance(contenido, str) else json.dumps(contenido)
    (carpeta / ARCHIVO_REGISTRO).write_text(texto, encoding="utf-8")


def test_registro_real_es_valido_y_cubre_el_corpus_actual() -> None:
    registro = cargar_registro(REGISTRO_REAL.parent)
    assert registro.nombre("Formato_Proyecto_de_Grado_ETIC_2026_limpio.pdf") == (
        "Formato de proyecto de grado"
    )
    assert registro.nombre("Formato_Anteproyecto_Poli_limpio.pdf") == "Formato de anteproyecto"
    assert len(registro.documentos) == 2


def test_sin_archivo_de_registro_devuelve_registro_vacio(tmp_path: Path) -> None:
    registro = cargar_registro(tmp_path)
    assert registro.documentos == []
    assert registro.nombre("Guia_Nueva_limpio.pdf") == "Guia Nueva"


def test_carga_nombre_version_y_procedencia(tmp_path: Path) -> None:
    _escribir(
        tmp_path,
        {
            "documentos": [
                {
                    "archivo": "Guia.pdf",
                    "nombre": "Guía de estilo",
                    "version": "2027",
                    "procedencia": "Biblioteca",
                }
            ]
        },
    )
    doc = cargar_registro(tmp_path).documentos[0]
    assert (doc.nombre, doc.version, doc.procedencia) == ("Guía de estilo", "2027", "Biblioteca")


@pytest.mark.parametrize(
    "contenido",
    [
        "{no es json",
        {"documentos": [{"archivo": "a.pdf"}]},
        {"documentos": [{"archivo": "a.pdf", "nombre": "A"}, {"archivo": "A.PDF", "nombre": "B"}]},
    ],
)
def test_registro_invalido_lanza_value_error(tmp_path: Path, contenido: object) -> None:
    _escribir(tmp_path, contenido)
    with pytest.raises(ValueError, match="no es válido"):
        cargar_registro(tmp_path)


def test_sin_registrar_lista_los_pdf_faltantes() -> None:
    registro = RegistroCorpus.model_validate({"documentos": [{"archivo": "a.pdf", "nombre": "A"}]})
    assert registro.sin_registrar(["A.pdf", "b.pdf"]) == ["b.pdf"]


@pytest.mark.parametrize(
    ("archivo", "esperado"),
    [
        ("Formato_Anteproyecto_Poli_limpio.pdf", "Formato Anteproyecto Poli"),
        ("Reglamento.pdf", "Reglamento"),
        ("_limpio.pdf", "_limpio.pdf"),
    ],
)
def test_nombre_por_defecto(archivo: str, esperado: str) -> None:
    assert nombre_por_defecto(archivo) == esperado
