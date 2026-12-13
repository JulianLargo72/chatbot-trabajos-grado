"""Puntaje SUS y tasa de éxito (HU16) con datos de prueba, no reales."""

import json
from pathlib import Path

import pytest

from app import cli
from app.services.usabilidad import (
    ITEMS,
    DatosInvalidosError,
    analizar,
    calificacion,
    guardar_reporte,
    leer_sus,
    leer_tareas,
    puntaje_sus,
)

CABECERA_SUS = "participante," + ",".join(f"p{i}" for i in range(1, 11))


def _sus(tmp: Path, filas: list[str], cabecera: str = CABECERA_SUS, separador: str = ",") -> Path:
    ruta = tmp / "sus.csv"
    texto = "\n".join([cabecera, *filas]).replace(",", separador)
    ruta.write_text(texto + "\n", encoding="utf-8")
    return ruta


def _tareas(tmp: Path, filas: list[str]) -> Path:
    ruta = tmp / "tareas.csv"
    ruta.write_text(
        "\n".join(["participante,tarea,exito,tiempo_s", *filas]) + "\n", encoding="utf-8"
    )
    return ruta


def test_el_cuestionario_tiene_diez_items() -> None:
    assert len(ITEMS) == 10


@pytest.mark.parametrize(
    ("respuestas", "esperado"),
    [
        ([5, 1, 5, 1, 5, 1, 5, 1, 5, 1], 100.0),  # lo mejor posible
        ([1, 5, 1, 5, 1, 5, 1, 5, 1, 5], 0.0),  # lo peor posible
        ([3] * 10, 50.0),  # neutro
        ([4, 2, 4, 2, 4, 2, 4, 2, 4, 2], 75.0),
        ([5, 2, 4, 1, 5, 1, 5, 2, 4, 1], 90.0),  # ejemplo clásico de Brooke
    ],
)
def test_puntaje_sus(respuestas: list[int], esperado: float) -> None:
    assert puntaje_sus(respuestas) == esperado


@pytest.mark.parametrize("respuestas", [[3] * 9, [3] * 11, [3] * 9 + [0], [3] * 9 + [6]])
def test_puntaje_sus_rechaza_respuestas_invalidas(respuestas: list[int]) -> None:
    with pytest.raises(DatosInvalidosError):
        puntaje_sus(respuestas)


@pytest.mark.parametrize(
    ("puntaje", "lectura"),
    [
        (95, "excelente"),
        (85, "excelente"),
        (72.5, "buena"),
        (70, "buena"),
        (60, "regular"),
        (30, "deficiente"),
    ],
)
def test_lectura_cualitativa(puntaje: float, lectura: str) -> None:
    assert calificacion(puntaje) == lectura


def test_lee_el_sus_con_coma_punto_y_coma_y_marca_de_excel(tmp_path: Path) -> None:
    fila = "P01,5,1,5,1,5,1,5,1,5,1"
    assert leer_sus(_sus(tmp_path, [fila])) == {"P01": [5, 1, 5, 1, 5, 1, 5, 1, 5, 1]}
    assert leer_sus(_sus(tmp_path, [fila], separador=";"))["P01"][0] == 5
    ruta = tmp_path / "excel.csv"
    ruta.write_bytes(b"\xef\xbb\xbf" + (CABECERA_SUS + "\n" + fila + "\n").encode())
    assert "P01" in leer_sus(ruta)


@pytest.mark.parametrize(
    "filas",
    [
        ["P01,5,1,5,1,5,1,5,1,5"],  # falta p10
        ["P01,5,1,5,1,5,1,5,1,5,9"],  # fuera de rango
        ["P01,5,1,5,1,5,1,5,1,5,x"],  # no es número
        [",5,1,5,1,5,1,5,1,5,1"],  # sin participante
        ["P01,3,3,3,3,3,3,3,3,3,3", "P01,3,3,3,3,3,3,3,3,3,3"],  # repetido
    ],
)
def test_sus_invalido(tmp_path: Path, filas: list[str]) -> None:
    with pytest.raises(DatosInvalidosError):
        leer_sus(_sus(tmp_path, filas))


def test_lee_las_tareas(tmp_path: Path) -> None:
    filas = leer_tareas(_tareas(tmp_path, ["P01,T1,1,42", "P01,T2,no,", "P02,T1,Sí,12,5"]))
    assert [(f["participante"], f["tarea"], f["exito"]) for f in filas] == [
        ("P01", "T1", True),
        ("P01", "T2", False),
        ("P02", "T1", True),
    ]
    assert filas[0]["tiempo_s"] == 42.0 and filas[1]["tiempo_s"] is None


@pytest.mark.parametrize(
    "filas", [["P01,T1,quizás,10"], ["P01,T1,1,diez"], ["P01,,1,10"], ["P01,T1,1,5", "P01,T1,0,5"]]
)
def test_tareas_invalidas(tmp_path: Path, filas: list[str]) -> None:
    with pytest.raises(DatosInvalidosError):
        leer_tareas(_tareas(tmp_path, filas))


def _cinco(tmp: Path, exito_p5: str = "0") -> tuple[Path, Path]:
    # P01..P05 con 75 puntos (≥ promedio); tareas T1 y T2; P05 falla T2
    sus = _sus(tmp, [f"P0{i},4,2,4,2,4,2,4,2,4,2" for i in range(1, 6)])
    filas = [f"P0{i},T1,1,30" for i in range(1, 6)] + [f"P0{i},T2,1,60" for i in range(1, 5)]
    filas.append(f"P05,T2,{exito_p5},90")
    return sus, _tareas(tmp, filas)


def test_analisis_completo(tmp_path: Path) -> None:
    sus, tareas = _cinco(tmp_path)
    rep = analizar(leer_sus(sus), leer_tareas(tareas))
    assert rep.cumple_minimo and rep.advertencias == []
    assert rep.sus["promedio"] == 75.0 and rep.sus["lectura"] == "buena"
    assert rep.tareas["intentos"] == 10 and rep.tareas["exitos"] == 9
    assert rep.tareas["tasa_exito"] == 90.0
    assert rep.tareas["por_tarea"]["T1"]["tasa_exito"] == 100.0
    assert rep.tareas["por_tarea"]["T2"] == {
        "intentos": 5,
        "exitos": 4,
        "tasa_exito": 80.0,
        "tiempo_promedio_s": 66.0,
    }


def test_advierte_si_hay_menos_de_cinco_participantes(tmp_path: Path) -> None:
    sus = leer_sus(_sus(tmp_path, ["P01,5,1,5,1,5,1,5,1,5,1", "P02,5,1,5,1,5,1,5,1,5,1"]))
    rep = analizar(sus, leer_tareas(_tareas(tmp_path, ["P01,T1,1,5", "P03,T1,1,5"])))
    assert not rep.cumple_minimo
    texto = " ".join(rep.advertencias)
    assert "Solo hay 2 participantes con SUS" in texto and "al menos 5" in texto
    assert "P02, P03" in texto  # aparecen en un solo archivo


def test_sin_datos_no_inventa_cifras() -> None:
    rep = analizar({}, [])
    assert rep.sus["promedio"] is None and rep.tareas["tasa_exito"] is None
    assert not rep.cumple_minimo


def test_reporte_markdown_y_json(tmp_path: Path) -> None:
    sus, tareas = _cinco(tmp_path)
    ruta_json, ruta_md = guardar_reporte(
        analizar(leer_sus(sus), leer_tareas(tareas)), tmp_path / "r"
    )
    texto = ruta_md.read_text(encoding="utf-8")
    assert "**Puntaje promedio: 75,0 de 100** (lectura: buena)" in texto
    assert "**Tasa de éxito global: 90,0 %** (9 de 10 intentos)" in texto
    assert "| T2 | 5 | 4 | 80,0 % | 66,0 |" in texto and "Atención" not in texto
    assert json.loads(ruta_json.read_text(encoding="utf-8"))["participantes_sus"] == 5


def test_reporte_sin_tiempos_omite_la_columna(tmp_path: Path) -> None:
    sus = leer_sus(_sus(tmp_path, ["P01,5,1,5,1,5,1,5,1,5,1"]))
    rep = analizar(sus, leer_tareas(_tareas(tmp_path, ["P01,T1,1,"])))
    _, ruta_md = guardar_reporte(rep, tmp_path / "r")
    texto = ruta_md.read_text(encoding="utf-8")
    assert "| Tarea | Intentos | Éxitos | Tasa de éxito |\n" in texto
    assert "Tiempo promedio" not in texto and "| T1 | 1 | 1 | 100,0 % |" in texto


def test_cli(tmp_path: Path, capsys) -> None:
    sus, tareas = _cinco(tmp_path)
    salida = tmp_path / "reportes"
    assert (
        cli.main(
            ["usabilidad", "--sus", str(sus), "--tareas", str(tareas), "--salida", str(salida)]
        )
        == 0
    )
    assert "SUS promedio: 75.0 (5 particip.)" in capsys.readouterr().out
    assert list(salida.glob("usabilidad_*.md"))


def test_cli_con_pocos_participantes_o_datos_malos_devuelve_1(tmp_path: Path, capsys) -> None:
    pocos = _sus(tmp_path, ["P01,5,1,5,1,5,1,5,1,5,1"])
    tareas = _tareas(tmp_path, ["P01,T1,1,5"])
    argumentos = ["usabilidad", "--tareas", str(tareas), "--salida", str(tmp_path / "r")]
    assert cli.main([*argumentos, "--sus", str(pocos)]) == 1
    assert "ATENCIÓN" in capsys.readouterr().out
    malo = _sus(tmp_path, ["P01,5,1,5,1,5,1,5,1,5,9"])
    assert cli.main([*argumentos, "--sus", str(malo)]) == 1
    assert "Datos inválidos" in capsys.readouterr().out
