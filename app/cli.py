"""Comandos de línea: ``python -m app.cli <comando>``.

- ``check``   verifica la clave de Gemini y los dos modelos configurados (usa la API real).
- ``ingest``  lectura, fragmentación, embeddings e indexación incremental en Chroma (HU03, HU04).
- ``indice``  estadísticas del índice persistente, sin reprocesar los PDF (HU04).
- ``buscar``  recupera los fragmentos más similares a una pregunta (prueba manual del índice).
- ``preguntar`` hace una consulta completa (recuperación + Gemini), igual que POST /api/chat.
- ``eval-chat`` comportamiento con Gemini en las categorías B y C del banco (HU08, HU09).
- ``prompt``  muestra el System Prompt vigente y sus mensajes estándar.
- ``eval``    hit rate top-k y análisis del umbral con el banco de preguntas (HU05).
"""

import argparse
import logging
import sys
import time
from collections.abc import Callable
from pathlib import Path

from app.core.config import obtener_configuracion
from app.core.logging import configurar_logging

logger = logging.getLogger("app.cli")


def cmd_check() -> int:
    """Hace una llamada mínima a cada modelo para confirmar que la clave y los nombres sirven."""
    from app.rag.models import crear_llm, crear_modelo_embeddings

    settings = obtener_configuracion()
    ok = True

    try:
        inicio = time.perf_counter()
        vector = crear_modelo_embeddings(settings).get_text_embedding("prueba de conexión")
        logger.info(
            "Embeddings OK",
            extra={
                "modelo": settings.gemini_embedding_model,
                "dimension": len(vector),
                "ms": round((time.perf_counter() - inicio) * 1000),
            },
        )
    except Exception as exc:
        ok = False
        logger.error(
            "Falló el modelo de embeddings",
            extra={"modelo": settings.gemini_embedding_model, "error": str(exc)},
        )

    try:
        inicio = time.perf_counter()
        respuesta = crear_llm(settings).complete("Responde solo con la palabra: listo")
        logger.info(
            "LLM OK",
            extra={
                "modelo": settings.gemini_llm_model,
                "respuesta": respuesta.text.strip()[:50],
                "ms": round((time.perf_counter() - inicio) * 1000),
            },
        )
    except Exception as exc:
        ok = False
        logger.error(
            "Falló el modelo de lenguaje",
            extra={"modelo": settings.gemini_llm_model, "error": str(exc)},
        )

    return 0 if ok else 1


def _imprimir_resumen(resultado) -> None:
    """Tabla legible para la terminal (evidencia de HU03 y HU04)."""
    print()
    encabezado = f"{'Archivo':<48} {'Estado':<12} {'Págs':>5} {'Frag':>5}"
    if resultado.indexado:
        encabezado += f" {'Vect':>5}"
    encabezado += f" {'Tok prom':>9} {'Tok min':>8} {'Tok max':>8}"
    print(encabezado)
    print("-" * len(encabezado))
    for a in resultado.archivos:
        fila = f"{a.archivo:<48} {a.estado:<12} {a.paginas:>5} {a.fragmentos:>5}"
        if resultado.indexado:
            fila += f" {a.vectores:>5}"
        tokens = (
            f" {a.tokens_promedio:>9} {a.tokens_min:>8} {a.tokens_max:>8}"
            if a.tokens_max
            else f" {'-':>9} {'-':>8} {'-':>8}"
        )
        print(fila + tokens)
    print("-" * len(encabezado))
    print(
        f"Documentos: {resultado.documentos} | Páginas: {resultado.paginas} | "
        f"Fragmentos: {resultado.fragmentos} | chunk_size={resultado.chunk_size} "
        f"chunk_overlap={resultado.chunk_overlap} | {resultado.segundos} s"
    )
    if resultado.indexado:
        verificacion = "OK" if resultado.verificacion_ok else "ERROR"
        print(
            f"Vectores en el índice: {resultado.vectores} | Dimensión: {resultado.dimension} | "
            f"Modelo: {resultado.modelo_embeddings} | Índice: {resultado.tamano_indice_mb} MB"
        )
        print(
            f"Nuevos: {resultado.contar('nuevo')} | Modificados: {resultado.contar('modificado')}"
            f" | Sin cambios: {resultado.contar('sin cambios')}"
            f" | Eliminados: {resultado.contar('eliminado')}"
            f" | Verificación fragmentos = vectores: {verificacion}"
        )
    print()


def cmd_ingest(exportar: Path | None, reset: bool, solo_fragmentar: bool) -> int:
    from app.services.ingestion import exportar_fragmentos, ingestar, procesar_corpus

    settings = obtener_configuracion()
    try:
        resultado = (
            procesar_corpus(settings) if solo_fragmentar else ingestar(settings, reset=reset)
        )
    except ValueError as exc:  # registro de documentos inválido
        logger.error(str(exc))
        return 1
    _imprimir_resumen(resultado)
    if resultado.sin_registro:
        print(
            "Aviso: estos PDF no tienen entrada en data/corpus/documentos.json y se citarán con "
            f"el nombre del archivo: {', '.join(resultado.sin_registro)}\n"
        )
    if exportar:
        exportar_fragmentos(resultado.nodos, exportar)
        logger.info(
            "Fragmentos exportados",
            extra={"archivo": str(exportar), "fragmentos": len(resultado.nodos)},
        )
    if resultado.documentos == 0:
        return 1
    return 0 if resultado.verificacion_ok in (None, True) else 1


def cmd_indice() -> int:
    """Abre el índice existente y muestra sus datos, sin leer los PDF ni llamar a Gemini."""
    from app.rag import index_store

    settings = obtener_configuracion()
    inicio = time.perf_counter()
    coleccion = index_store.obtener_coleccion(settings)
    archivos = index_store.archivos_indexados(coleccion)
    ms = round((time.perf_counter() - inicio) * 1000)
    print()
    print(f"{'Archivo':<48} {'Vectores':>8}  Hash (SHA-256)")
    print("-" * 80)
    for archivo in sorted(archivos.values(), key=lambda a: a.file_name):
        print(f"{archivo.file_name:<48} {archivo.vectores:>8}  {archivo.file_hash[:16]}…")
    print("-" * 80)
    print(
        f"Colección: {settings.chroma_collection} | Vectores: {coleccion.count()} | "
        f"Dimensión: {index_store.dimension(coleccion)} | "
        f"Modelo: {(coleccion.metadata or {}).get(index_store.CLAVE_MODELO)} | "
        f"Disco: {round(index_store.tamano_en_disco(settings.chroma_dir) / 2**20, 2)} MB | "
        f"Carga: {ms} ms"
    )
    print()
    return 0 if coleccion.count() > 0 else 1


def cmd_buscar(pregunta: str, top_k: int | None) -> int:
    """Recupera los fragmentos más parecidos a la pregunta (no usa el LLM)."""
    from app.rag.retriever import crear_recuperador

    settings = obtener_configuracion()
    recuperador = crear_recuperador(settings)
    fragmentos = recuperador.recuperar(pregunta, top_k=top_k)
    print(f"\nPregunta: {pregunta}\n")
    for posicion, f in enumerate(fragmentos, start=1):
        marca = "" if f.similitud >= settings.similarity_threshold else "  (bajo el umbral)"
        print(f"{posicion}. {f.documento} | pág. {f.pagina} | similitud {f.similitud:.3f}{marca}")
        print(f"   {f.texto.replace(chr(10), ' ')[:220]}…\n")
    return 0 if fragmentos else 1


def cmd_preguntar(pregunta: str) -> int:
    """Consulta completa desde la terminal: usa 1 embedding y 1 llamada al LLM."""
    from app.services.chat import ServicioNoDisponibleError, crear_servicio_chat

    settings = obtener_configuracion()
    servicio = crear_servicio_chat(settings)
    try:
        r = servicio.responder(pregunta)
    except ServicioNoDisponibleError as exc:
        logger.error(str(exc))
        return 1
    print(f"\nPregunta: {pregunta}\nTipo: {r.tipo} | {r.ms} ms\n\n{r.respuesta}\n")
    for f in r.fuentes:
        print(f"  - {f.documento} | pág. {f.pagina} | puntaje {f.puntaje:.3f}")
    print()
    return 0


def cmd_eval_chat(
    banco: Path, salida: Path, categorias: list[str], ids: list[str], pausa: float
) -> int:
    """Evalúa HU08/HU09 con el modelo real; guarda el reporte con las respuestas completas."""
    from app.services.behavior_eval import evaluar_comportamiento, guardar_reporte
    from app.services.chat import crear_servicio_chat
    from app.services.evaluation import cargar_banco

    settings = obtener_configuracion()
    servicio = crear_servicio_chat(settings)

    def progreso(n: int, total: int, pid: str) -> None:
        print(f"\r  Consultando {n}/{total} ({pid})   ", end="", flush=True)

    reporte = evaluar_comportamiento(
        cargar_banco(banco),
        servicio,
        settings,
        categorias=tuple(categorias),
        ids=tuple(ids),
        pausa=pausa,
        progreso=progreso,
    )
    print("\r" + " " * 40 + "\r", end="")
    _, ruta_md = guardar_reporte(reporte, salida)

    print()
    for r in reporte.resultados:
        marca = "OK " if r.correcto else "XX "
        print(f"  {marca} {r.id} esperado={r.tipo_esperado:<17} obtenido={r.tipo_obtenido}")
    print()
    for cat, res in reporte.resumen.items():
        print(f"  Categoría {cat}: {res['correctas']} de {res['total']} correctas")
    print(f"\nReporte (con las respuestas completas): {ruta_md}\n")
    return 0 if all(r.correcto for r in reporte.resultados) else 1


def cmd_linea_base(banco: Path, salida: Path, pausa: float) -> int:
    """HU15: chatbot frente a Gemini sin recuperación, con las preguntas de la categoría A."""
    from app.services.chat import crear_servicio_chat
    from app.services.evaluation import cargar_banco
    from app.services.linea_base import comparar, crear_generador_sin_rag, guardar_reporte

    settings = obtener_configuracion()
    servicio = crear_servicio_chat(settings)

    def progreso(n: int, total: int, pid: str) -> None:
        print(f"\r  Comparando {n}/{total} ({pid})   ", end="", flush=True)

    reporte = comparar(
        cargar_banco(banco),
        servicio,
        crear_generador_sin_rag(settings),
        settings,
        pausa=pausa,
        progreso=progreso,
    )
    print("\r" + " " * 40 + "\r", end="")
    ruta_json, ruta_md = guardar_reporte(reporte, salida)
    errores = sum(
        1 for r in reporte.resultados for s in (r.chatbot, r.gemini) if s.error is not None
    )
    print(f"\n  {len(reporte.resultados)} preguntas comparadas; respuestas con error: {errores}")
    print(f"  Reporte lado a lado: {ruta_md}")
    print(f"  Clasifica a mano en: {ruta_json}\n")
    return 0 if errores == 0 else 1


def cmd_linea_base_resumen(reporte: Path) -> int:
    """HU15: porcentajes por sistema a partir de la clasificación hecha a mano."""
    import json

    from app.services.linea_base import resumen_markdown, resumir

    datos = json.loads(reporte.read_text(encoding="utf-8"))
    texto = resumen_markdown(resumir(datos), len(datos["resultados"]))
    destino = reporte.with_name(reporte.stem + "_resumen.md")
    destino.write_text(texto, encoding="utf-8")
    print(texto)
    print(f"Guardado en {destino}")
    return 0


def cmd_carga(url: str, concurrencia: int, banco: Path, salida: Path) -> int:
    """HU17: consultas simultáneas contra el backend desplegado."""
    import asyncio

    from app.services.carga import ejecutar_carga, guardar_reporte
    from app.services.evaluation import cargar_banco

    preguntas = [(p.id, p.pregunta) for p in cargar_banco(banco).preguntas if p.categoria == "A"]
    if concurrencia > len(preguntas):
        print(f"El banco tiene {len(preguntas)} preguntas de categoría A; pide {concurrencia}.")
        return 1
    reporte = asyncio.run(ejecutar_carga(url, preguntas[:concurrencia]))
    _, ruta_md = guardar_reporte(reporte, salida)
    r = reporte.resumen
    print(
        f"\n  {r['correctas']} de {r['enviadas']} correctas; promedio {r['tiempo_promedio_ms']} ms"
    )
    print(f"  Reporte: {ruta_md}\n")
    return 0 if r["todas_sin_errores"] else 1


def cmd_usabilidad(sus: Path, tareas: Path, salida: Path) -> int:
    """HU16: puntaje SUS y tasa de éxito a partir de los CSV que llena el asesor."""
    from app.services.usabilidad import (
        DatosInvalidosError,
        analizar,
        guardar_reporte,
        leer_sus,
        leer_tareas,
    )

    try:
        reporte = analizar(leer_sus(sus), leer_tareas(tareas))
    except DatosInvalidosError as exc:
        print(f"Datos inválidos: {exc}")
        return 1
    _, ruta_md = guardar_reporte(reporte, salida)
    print(f"\n  SUS promedio: {reporte.sus['promedio']} ({reporte.participantes_sus} particip.)")
    print(f"  Tasa de éxito de las tareas: {reporte.tareas['tasa_exito']} %")
    for aviso in reporte.advertencias:
        print(f"  ATENCIÓN: {aviso}")
    print(f"  Reporte: {ruta_md}\n")
    return 0 if reporte.cumple_minimo else 1


def cmd_prompt() -> int:
    from app.rag import prompts

    print(f"\n=== System Prompt v{prompts.VERSION_PROMPT} ===\n\n{prompts.SYSTEM_PROMPT}")
    print(f"=== Mensaje sin información (HU08) ===\n{prompts.MENSAJE_SIN_INFORMACION}\n")
    print(f"=== Mensaje fuera de dominio (HU09) ===\n{prompts.MENSAJE_FUERA_DE_DOMINIO}\n")
    return 0


def cmd_eval(banco: Path, salida: Path, max_k: int, solo_a: bool, pausa: float) -> int:
    """Calcula el hit rate (HU05), guarda el reporte y sugiere el umbral de similitud."""
    from app.rag.retriever import crear_recuperador
    from app.services.evaluation import cargar_banco, evaluar, guardar_reporte

    settings = obtener_configuracion()
    datos = cargar_banco(banco)
    recuperador = crear_recuperador(settings)

    def progreso(n: int, total: int, pid: str) -> None:
        print(f"\r  Evaluando {n}/{total} ({pid})   ", end="", flush=True)

    reporte = evaluar(
        datos,
        recuperador,
        settings,
        max_k=max_k,
        categorias=("A",) if solo_a else ("A", "B", "C"),
        pausa=pausa,
        progreso=progreso,
    )
    print("\r" + " " * 40 + "\r", end="")
    ruta_json, ruta_md = guardar_reporte(reporte, salida)

    m, u = reporte.metricas, reporte.umbral
    print()
    print(f"Preguntas categoría A: {m['preguntas_categoria_a']} | chunk_size={settings.chunk_size}")
    for k, v in m["hit_rate_documento"].items():
        print(
            f"  Hit rate documento @{k}: {v * 100:5.1f} %   página @{k}: "
            f"{m['hit_rate_pagina'][k] * 100:5.1f} %"
        )
    print(f"  MRR documento: {m['mrr_documento']:.3f}")
    for d in reporte.por_documento.values():
        print(f"  {d['archivo']:<48} top-3: {d['hit_rate_top3'] * 100:5.1f} %")
    fallos = [
        r
        for r in reporte.preguntas
        if r.categoria == "A" and (r.pos_documento is None or r.pos_documento > 3)
    ]
    if fallos:
        print("  Fallos en top-3: " + ", ".join(r.id for r in fallos))
    estado = "CUMPLE" if reporte.cumple_meta else "NO CUMPLE"
    print(f"\nMeta HU05 (hit rate top-3 >= 80 %): {estado} ({reporte.hit_rate_top3 * 100:.1f} %)")
    for cat, est in u["similitud_max_por_categoria"].items():
        if est:
            print(
                f"  Similitud máx. cat. {cat}: min {est['min']:.3f} | "
                f"prom {est['promedio']:.3f} | max {est['max']:.3f}"
            )
    if u["sugerido"] is not None:
        print(f"  Umbral actual: {u['actual']} | sugerido: {u['sugerido']}")
    print(f"\nReporte: {ruta_md}\n         {ruta_json}\n")
    return 0 if reporte.cumple_meta else 1


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description=__doc__)
    sub = parser.add_subparsers(dest="comando", required=True)
    sub.add_parser("check", help="Verifica la clave y los modelos de Gemini")

    p_ingest = sub.add_parser("ingest", help="Indexa los PDF de data/corpus en Chroma")
    p_ingest.add_argument(
        "--exportar",
        type=Path,
        metavar="RUTA",
        help="Guarda los fragmentos procesados en JSONL (p. ej. eval/reports/fragmentos.jsonl)",
    )
    p_ingest.add_argument(
        "--reset", action="store_true", help="Borra el índice y lo reconstruye desde cero"
    )
    p_ingest.add_argument(
        "--solo-fragmentar",
        action="store_true",
        help="Solo lee y fragmenta (sin embeddings ni índice; no consume cuota)",
    )

    sub.add_parser("indice", help="Muestra el estado del índice sin reprocesar")
    p_buscar = sub.add_parser("buscar", help="Recupera los fragmentos más similares")
    p_buscar.add_argument("pregunta", help="Pregunta en lenguaje natural (entre comillas)")
    p_buscar.add_argument("--top-k", type=int, default=None, help="Cantidad de fragmentos")

    p_preg = sub.add_parser("preguntar", help="Consulta completa con Gemini (como /api/chat)")
    p_preg.add_argument("pregunta", help="Pregunta en lenguaje natural (entre comillas)")

    p_echat = sub.add_parser("eval-chat", help="Categorías B y C con Gemini (HU08, HU09)")
    p_echat.add_argument(
        "--banco", type=Path, default=Path("eval/banco_preguntas.json"), help="Banco JSON"
    )
    p_echat.add_argument(
        "--salida", type=Path, default=Path("eval/reports"), help="Carpeta de reportes"
    )
    p_echat.add_argument(
        "--categorias",
        nargs="*",
        default=["B", "C"],
        choices=["A", "B", "C"],
        help="Categorías a evaluar (por defecto B y C)",
    )
    p_echat.add_argument(
        "--ids", nargs="*", default=[], help="Preguntas adicionales por ID (p. ej. D02 D14)"
    )
    p_echat.add_argument(
        "--pausa", type=float, default=0.0, help="Segundos entre preguntas (cuota gratuita)"
    )
    p_base = sub.add_parser(
        "linea-base", help="Chatbot frente a Gemini sin recuperación, categoría A (HU15)"
    )
    p_base.add_argument(
        "--banco", type=Path, default=Path("eval/banco_preguntas.json"), help="Banco JSON"
    )
    p_base.add_argument(
        "--salida", type=Path, default=Path("eval/reports"), help="Carpeta de reportes"
    )
    p_base.add_argument(
        "--pausa", type=float, default=0.0, help="Segundos entre preguntas (cuota gratuita)"
    )
    p_resumen = sub.add_parser(
        "linea-base-resumen", help="Porcentajes de la comparación ya clasificada a mano (HU15)"
    )
    p_resumen.add_argument(
        "reporte", type=Path, help="El .json de linea-base, con la clasificación"
    )
    p_carga = sub.add_parser("carga", help="Consultas simultáneas al backend desplegado (HU17)")
    p_carga.add_argument(
        "--url", required=True, help="URL del backend, p. ej. https://....onrender.com"
    )
    p_carga.add_argument("--concurrencia", type=int, default=10, help="Consultas a la vez")
    p_carga.add_argument(
        "--banco", type=Path, default=Path("eval/banco_preguntas.json"), help="Banco JSON"
    )
    p_carga.add_argument(
        "--salida", type=Path, default=Path("eval/reports"), help="Carpeta de reportes"
    )
    p_us = sub.add_parser("usabilidad", help="Puntaje SUS y tasa de éxito desde los CSV (HU16)")
    p_us.add_argument(
        "--sus", type=Path, required=True, help="CSV del SUS (participante, p1 a p10)"
    )
    p_us.add_argument(
        "--tareas", type=Path, required=True, help="CSV de tareas (participante, tarea, exito)"
    )
    p_us.add_argument(
        "--salida", type=Path, default=Path("eval/reports"), help="Carpeta de reportes"
    )
    sub.add_parser("prompt", help="Muestra el System Prompt vigente")

    p_eval = sub.add_parser("eval", help="Hit rate top-k con el banco de preguntas (HU05)")
    p_eval.add_argument(
        "--banco", type=Path, default=Path("eval/banco_preguntas.json"), help="Banco JSON"
    )
    p_eval.add_argument(
        "--salida", type=Path, default=Path("eval/reports"), help="Carpeta de reportes"
    )
    p_eval.add_argument("--max-k", type=int, default=5, help="Fragmentos por pregunta")
    p_eval.add_argument(
        "--solo-a", action="store_true", help="Solo categoría A (sin análisis de umbral)"
    )
    p_eval.add_argument(
        "--pausa", type=float, default=0.0, help="Segundos entre preguntas (cuota gratuita)"
    )
    args = parser.parse_args(argv)

    settings = obtener_configuracion()
    configurar_logging(settings.log_level, json_format=False)

    comandos: dict[str, Callable[[], int]] = {
        "check": cmd_check,
        "ingest": lambda: cmd_ingest(args.exportar, args.reset, args.solo_fragmentar),
        "indice": cmd_indice,
        "buscar": lambda: cmd_buscar(args.pregunta, args.top_k),
        "preguntar": lambda: cmd_preguntar(args.pregunta),
        "eval-chat": lambda: cmd_eval_chat(
            args.banco, args.salida, args.categorias, args.ids, args.pausa
        ),
        "linea-base": lambda: cmd_linea_base(args.banco, args.salida, args.pausa),
        "linea-base-resumen": lambda: cmd_linea_base_resumen(args.reporte),
        "carga": lambda: cmd_carga(args.url, args.concurrencia, args.banco, args.salida),
        "usabilidad": lambda: cmd_usabilidad(args.sus, args.tareas, args.salida),
        "prompt": cmd_prompt,
        "eval": lambda: cmd_eval(args.banco, args.salida, args.max_k, args.solo_a, args.pausa),
    }
    try:
        return comandos[args.comando]()
    except (RuntimeError, FileNotFoundError) as exc:  # falta la clave, el corpus o el índice
        logger.error(str(exc))
        return 1


if __name__ == "__main__":
    sys.exit(main())
