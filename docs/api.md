# API

Documentación interactiva en `/docs` (Swagger) y esquema en `/openapi.json`.
URL pública: https://chatbot-trabajos-grado-api.onrender.com

| Método y ruta | Para qué | Autenticación |
|---|---|---|
| `GET /health` | Estado del servicio | Ninguna |
| `POST /api/chat` | Responder una pregunta con fuentes (HU06, HU07) | Ninguna |
| `POST /api/feedback` | Calificar una respuesta (HU14) | Ninguna |
| `GET /api/admin/calificaciones` | Consultar las calificaciones (HU14) | `X-Admin-Key` |
| `POST /api/admin/ingest` | Reindexar el corpus (HU04) | `X-Admin-Key` |

Los errores siguen el formato de FastAPI: `{ "detail": "mensaje" }`. Las respuestas 429 traen la cabecera
`Retry-After` (segundos), que el CORS expone para que el frontend pueda leerla.

## Salud

`GET /health` no llama a Gemini, así que responde rápido y no gasta cuota. Lo usan la verificación del
despliegue y el frontend para despertar el servicio.

```json
{
  "estado": "ok",
  "version": "0.5.2",
  "modelo_llm": "gemini-3.5-flash-lite",
  "modelo_embeddings": "gemini-embedding-001",
  "clave_gemini_configurada": true,
  "indice_existe": true
}
```

## Chat (HU06, HU07)

`POST /api/chat`

```json
// Solicitud
{ "pregunta": "¿Cuál es la extensión máxima del resumen?" }

// Respuesta 200
{
  "respuesta": "La extensión máxima del resumen es de 300 palabras (Formato de proyecto de grado, p. 1).",
  "fuentes": [
    {
      "documento": "Formato_Proyecto_de_Grado_ETIC_2026_limpio.pdf",
      "nombre": "Formato de proyecto de grado",
      "pagina": "1",
      "puntaje": 0.701
    }
  ],
  "tipo": "respondida"
}
```

- `pregunta`: de 3 a 1000 caracteres; los espacios sobrantes se eliminan antes de validar.
- `tipo`: `respondida`, `sin_informacion` (HU08) o `fuera_de_dominio` (HU09).
- `fuentes`: exactamente los fragmentos enviados a Gemini como contexto, uno por documento y página; vacía
  cuando no hay respuesta. `nombre` es el nombre legible del registro (`data/corpus/documentos.json`) y
  `puntaje` es la similitud coseno (0 a 1).
- Flujo: recuperación de los `TOP_K` fragmentos más parecidos → filtro por `SIMILARITY_THRESHOLD` → Gemini con
  el System Prompt versionado (`app/rag/prompts.py`) → las etiquetas `[SIN_INFORMACION]` y
  `[FUERA_DE_DOMINIO]` se reemplazan por mensajes estándar. Sin fragmentos relevantes nunca se devuelve una
  respuesta generada.

| Código | Cuándo |
|---|---|
| 200 | Respuesta generada o mensaje estándar (sin información o fuera de dominio) |
| 422 | Pregunta vacía, de menos de 3 caracteres o de más de 1000 (no consume cuota) |
| 429 | Más de 30 consultas por minuto desde la misma IP (`LIMITE_CHAT_POR_MINUTO`) o más de 60 por minuto entre todas las IP (`LIMITE_CHAT_GLOBAL_POR_MINUTO`) |
| 503 | Gemini no responde (tiempo de espera o cuota agotada, en ese caso con `Retry-After: 60`) o el índice no existe |

## Calificaciones (HU14)

`POST /api/feedback` guarda la valoración de una respuesta. No llama a Gemini y no guarda la IP ni ningún
otro dato del estudiante.

```json
{
  "pregunta": "¿Cuál es la extensión máxima del resumen?",
  "respuesta": "La extensión máxima del resumen es de 300 palabras (Formato de proyecto de grado, p. 1).",
  "fuentes": [
    { "documento": "Formato_Proyecto_de_Grado_ETIC_2026_limpio.pdf", "nombre": "Formato de proyecto de grado", "pagina": "1", "puntaje": 0.701 }
  ],
  "tipo": "respondida",
  "util": true
}
```

- Límites: `pregunta` de 3 a 1000 caracteres, `respuesta` hasta 8000, `fuentes` hasta 10. No acepta campos
  adicionales.
- Antes de guardar se tapan los correos y los números de 7 o más dígitos de la pregunta y la respuesta
  (`[correo]`, `[número]`).
- Se guardan en Turso (`TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`), hasta `CALIFICACIONES_MAX_FILAS` (5000); al
  superarlas se descartan las más antiguas.

| Código | Cuándo |
|---|---|
| 204 | Calificación guardada (sin cuerpo) |
| 422 | Datos inválidos, demasiado largos o con campos adicionales |
| 429 | Más de 10 calificaciones por minuto desde la misma IP (`LIMITE_CALIFICACIONES_POR_MINUTO`) |
| 503 | Turso no está configurado o no responde (mensaje genérico; el detalle queda solo en el log) |

## Administración

Las rutas `/api/admin/*` exigen la cabecera `X-Admin-Key` con el valor de `ADMIN_API_KEY` (una clave larga y
aleatoria, solo en las variables de Render y en el `.env` local). La vista `/admin` del frontend usa
`GET /api/admin/calificaciones` con la clave que escribe el administrador; la clave no se guarda en el
navegador.

### `GET /api/admin/calificaciones`

Parámetros: `limite` (1 a 100, por defecto 50) y `desplazamiento` (0 o más, por defecto 0). Devuelve las
calificaciones más recientes primero y el resumen de totales.

```json
{
  "resumen": { "total": 12, "utiles": 10, "no_utiles": 2 },
  "calificaciones": [
    {
      "id": 12,
      "creada_en": "2026-12-13T18:32:10Z",
      "pregunta": "¿Cuál es la extensión máxima del resumen?",
      "respuesta": "La extensión máxima del resumen es de 300 palabras (Formato de proyecto de grado, p. 1).",
      "fuentes": [{ "documento": "Formato_Proyecto_de_Grado_ETIC_2026_limpio.pdf", "nombre": "Formato de proyecto de grado", "pagina": "1", "puntaje": 0.701 }],
      "tipo": "respondida",
      "util": true
    }
  ]
}
```

Códigos: 200; 401 con clave inválida; 422 con parámetros fuera de rango; 429 con demasiados intentos
fallidos; 503 si Turso no responde o si `ADMIN_API_KEY` no está configurada.

### `POST /api/admin/ingest`

Ingesta incremental: solo procesa los PDF nuevos o modificados de `data/corpus/`; con `?reset=true`
reconstruye el índice. `estado` de cada archivo: `nuevo`, `modificado`, `sin cambios` o `eliminado`. Usa Gemini para los embeddings. Al terminar, el servicio de chat recarga el índice.

```json
{
  "documentos": 2,
  "paginas": 6,
  "fragmentos": 9,
  "vectores": 9,
  "dimension": 3072,
  "modelo_embeddings": "gemini-embedding-001",
  "verificacion_ok": true,
  "segundos": 2.1,
  "archivos": [
    { "archivo": "Formato_Anteproyecto_Poli_limpio.pdf", "estado": "sin cambios", "paginas": 3, "fragmentos": 5, "vectores": 5 },
    { "archivo": "Formato_Proyecto_de_Grado_ETIC_2026_limpio.pdf", "estado": "sin cambios", "paginas": 3, "fragmentos": 4, "vectores": 4 }
  ],
  "sin_registro": []
}
```

Códigos: 200; 401 con clave inválida; 404 si no existe la carpeta del corpus; 409 si ya hay una ingesta en
curso o si el índice se construyó con otro modelo de embeddings (pide `reset=true`); 422 si
`documentos.json` no es válido; 429 con demasiados intentos fallidos; 503 si `ADMIN_API_KEY` no está
configurada.

### Protecciones

- La clave se compara en tiempo constante.
- Las claves incorrectas se cuentan en conjunto, no por IP. Pasadas 10 por minuto
  (`LIMITE_ADMIN_FALLOS_POR_MINUTO`) responden 429, pero la clave correcta nunca se bloquea, así que nadie
  puede dejar fuera al administrador. Lo que hace inviable adivinar la clave es su longitud: al arrancar se
  avisa en el log si tiene menos de 32 caracteres.
- Las respuestas llevan `Cache-Control: no-store`.
- Los logs ocultan las claves de Google, de administración y de Turso si aparecen en un mensaje.
