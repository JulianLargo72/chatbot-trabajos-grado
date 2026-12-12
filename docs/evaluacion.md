# Evaluación

Los reportes se guardan en `eval/reports/` y se versionan como evidencia.

## Evaluación de la recuperación (HU05)

`eval/banco_preguntas.json` es el Anexo A en formato máquina: 33 preguntas (23 de categoría A con
documento y páginas esperadas, 5 de categoría B y 5 de categoría C). `python -m app.cli eval`:

1. Recupera los 5 fragmentos más similares de cada pregunta (una consulta de embeddings por pregunta).
2. Calcula, para la categoría A, el **hit rate de documento @1, @3 y @5** (criterio de HU05: el documento
   esperado aparece en el top-3 en ≥ 80 % de los casos), el hit rate de página y el MRR.
3. Registra la similitud máxima de las categorías A, B y C y barre umbrales de 0,40 a 0,90 para sugerir
   `SIMILARITY_THRESHOLD` (insumo para HU08).
4. Guarda el reporte en `eval/reports/hit_rate_<fecha>_cs<chunk_size>.md` y `.json` (se versionan como
   evidencia).

Para experimentar con la fragmentación: cambiar `CHUNK_SIZE`/`CHUNK_OVERLAP` en `.env`, ejecutar
`python -m app.cli ingest --reset` y luego `python -m app.cli eval`; cada reporte queda con su configuración.

## Reglas de comportamiento (HU08, HU09)

El System Prompt está documentado en [`docs/system_prompt.md`](docs/system_prompt.md) (generado a partir de
`app/rag/prompts.py`; una prueba verifica que ambos coincidan). `python -m app.cli eval-chat` envía las
preguntas B y C del banco al chat completo con Gemini (10 consultas), compara el `tipo` obtenido con el
esperado y guarda `eval/reports/comportamiento_<fecha>.md` con las respuestas completas.
