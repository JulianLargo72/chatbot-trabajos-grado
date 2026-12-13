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

## Comparación con Gemini sin recuperación (HU15)

`python -m app.cli linea-base --pausa 8` aplica las 23 preguntas de la categoría A al chatbot y a Gemini sin
recuperación, en las mismas condiciones: el mismo modelo y los mismos parámetros de generación (temperatura,
nivel de razonamiento y máximo de tokens). La única diferencia es la recuperación aumentada:

- **Chatbot:** el flujo completo (recuperación, System Prompt y filtro de similitud).
- **Gemini sin recuperación:** recibe solo la pregunta, sin fragmentos ni System Prompt. Si llega al límite de
  tokens de salida, el texto se conserva y se marca como cortado.

Ante un 429 de la cuota gratuita (que se mide por minuto) espera 65 s y reintenta hasta dos veces.

Genera `eval/reports/linea_base_<fecha>.md` (respuesta esperada y las dos respuestas lado a lado) y el `.json`
con la misma información. **La clasificación la hace el asesor a mano** en el `.json`: en cada pregunta y para
cada sistema, `correcta` y `sustentada` en `true` o `false` (`null` = sin clasificar). Después,
`python -m app.cli linea-base-resumen eval/reports/linea_base_<fecha>.json` calcula, por sistema, el porcentaje
de respuestas correctas, sustentadas en el corpus y no sustentadas, y lo guarda en `..._resumen.md`.

## Prueba de carga (HU17)

`python -m app.cli carga --url https://chatbot-trabajos-grado-api.onrender.com --concurrencia 10` despierta el
servicio (`GET /health`, fuera de la medición), envía las primeras 10 preguntas de la categoría A al mismo
tiempo a `POST /api/chat` y guarda `eval/reports/carga_<fecha>.md` con cuántas respondieron sin error y el
tiempo promedio, la mediana y el máximo. Cada tanda gasta 10 consultas de la cuota de Gemini y cabe en el
límite de 30 por minuto y por IP.
