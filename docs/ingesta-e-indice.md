# Ingesta, corpus e índice vectorial

## Ingesta (HU03)

1. Copiar los PDF oficiales en `data/corpus/` (los dos del corpus actual ya están en el repositorio).
2. `python -m app.cli ingest` lee cada página con `pypdf`, conserva `file_name` y `page_label`
   (la etiqueta de página impresa del PDF), elimina
   encabezados/pies repetidos, números de página sueltos y viñetas de Word, y fragmenta con
   `SentenceSplitter` (`CHUNK_SIZE`, `CHUNK_OVERLAP`).
3. Cada página es un documento independiente, así que ningún fragmento mezcla dos páginas y la
   cita *documento + página* siempre es exacta.

## Documentos del corpus y registro

`data/corpus/documentos.json` (sí se versiona) le asigna a cada PDF el nombre que aparece en las citas,
su versión y su procedencia:

```json
{ "archivo": "Formato_Anteproyecto_Poli_limpio.pdf", "nombre": "Formato de anteproyecto",
  "version": "Vigente", "procedencia": "Facultad de Ingeniería, Diseño e Innovación" }
```

Agregar un documento no requiere cambiar el código:

1. Copiar el PDF limpio en `data/corpus/` y comprobar que tiene texto extraíble:
   `python -m app.cli ingest --solo-fragmentar`.
2. Añadir su entrada en `documentos.json`. Si falta, el PDF se indexa igual y se cita con el nombre del
   archivo; la ingesta lo avisa (`sin_registro` en la respuesta de `POST /api/admin/ingest`).
3. Reindexar con `POST /api/admin/ingest` (o `python -m app.cli ingest` con la API detenida).
4. Agregar al banco dos o tres preguntas sobre el documento nuevo, revisar que las preguntas de la
   categoría B sigan sin respuesta en el corpus y ejecutar `python -m app.cli eval` para confirmar que
   el hit rate top-3 sigue en 80 % o más.

Para retirar un documento basta con borrar el PDF y su entrada, y reindexar.

## Índice vectorial (HU04)

- **Base vectorial:** ChromaDB persistente en `data/chroma/` (colección `reglamentos`, distancia coseno).
- **Embeddings:** `gemini-embedding-001` (3072 dimensiones). LlamaIndex usa `RETRIEVAL_DOCUMENT` al
  indexar y `RETRIEVAL_QUERY` al consultar.
- **Mismo modelo garantizado:** la colección guarda el modelo con que se construyó; si `.env` indica
  otro, la ingesta y la consulta se detienen y piden `--reset`.
- **Ingesta incremental e idempotente:** se compara el SHA-256 de cada PDF con el guardado en el
  índice. Solo se embeben los archivos nuevos o modificados; los retirados del corpus se eliminan.
  Los IDs de los fragmentos son deterministas, por lo que repetir la ingesta no duplica vectores.
- **Verificación:** al terminar se comprueba que *fragmentos = vectores* por archivo y en total.
- **Reindexar sin reiniciar:** `POST /api/admin/ingest` con la cabecera `X-Admin-Key: <ADMIN_API_KEY>`
  (`?reset=true` para reconstruir). Responde 401 con clave inválida, 404 si no existe la carpeta del corpus,
  409 si ya hay una ingesta en curso o si el índice se construyó con otro modelo de embeddings, 422 si
  `documentos.json` no es válido y 503 si `ADMIN_API_KEY` no está configurada (detalle en [`api.md`](api.md)).
- **Puntaje de similitud:** el adaptador de Chroma de LlamaIndex devuelve `exp(-distancia)`; el sistema
  lo convierte a similitud coseno real (`1 + ln(puntaje)`) para que `SIMILARITY_THRESHOLD` sea interpretable.
