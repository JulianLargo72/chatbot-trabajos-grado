# Decisiones técnicas y configuración

## Decisiones técnicas

| Decisión | Elección | Motivo |
|---|---|---|
| Arquitectura | Monolito modular | Una configuración y un mismo modelo de embeddings en ingesta y consulta |
| Orquestación | LlamaIndex | Lectura, fragmentación, índice y recuperación integrados |
| Base vectorial | ChromaDB local persistente | Sin servidor adicional |
| LLM y embeddings | `gemini-3.5-flash-lite` + `gemini-embedding-001` (plan gratuito) | Configurables en `.env`. `gemini-2.5-flash` ya no se ofrece a usuarios nuevos y `gemini-3.8-flash` tiene ~20 solicitudes/día gratis; `text-embedding-004` fue retirado el 14-01-2026 |
| API | FastAPI | Documentación Swagger automática en `/docs` |
| Calificaciones (HU14) | Turso (libSQL) por HTTP con `httpx` | El disco gratuito de Render es efímero, así que una base local se perdería al dormirse o redesplegar el servicio. Turso tiene plan gratuito sin tarjeta y no exige dependencias nuevas: el cliente usa `httpx`, que ya es de la aplicación |

## Configuración

Todos los parámetros están en `app/core/config.py` y se leen desde `.env` (plantilla en `.env.example`).

| Variable | Valor por defecto | Uso |
|---|---|---|
| `GEMINI_LLM_MODEL` | `gemini-3.5-flash-lite` | Modelo que redacta las respuestas (cuota gratuita amplia) |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` | Debe ser el mismo en ingesta y consulta |
| `LLM_TEMPERATURE` | *(vacío)* | Gemini 3.x usa su valor por defecto; la fidelidad se controla con el System Prompt y el umbral |
| `LLM_THINKING_LEVEL` | `low` | Razonamiento interno de Gemini 3.x (menor latencia y consumo) |
| `LLM_MAX_OUTPUT_TOKENS` | `1024` | Longitud máxima de la respuesta |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` | `512` / `64` | Tamaño y solapamiento de fragmentos (tokens) |
| `TOP_K` | `3` | Fragmentos recuperados por pregunta |
| `SIMILARITY_THRESHOLD` | `0.67` | Por debajo se responde «sin información» (HU08) |
| `LOG_JSON` | `true` | Logs en JSON (evidencia) o texto legible |
| `TURSO_DATABASE_URL` | *(vacío)* | URL de la base de Turso (`libsql://` o `https://`). Sin ella, calificar responde 503 |
| `TURSO_AUTH_TOKEN` | *(vacío)* | Token de la base; solo en `.env` y en las variables de Render |
| `CALIFICACIONES_MAX_FILAS` | `5000` | Al superarlas se descartan las más antiguas |
| `LIMITE_CALIFICACIONES_POR_MINUTO` | `10` | Calificaciones por minuto y por IP en `/api/feedback` |
| `LIMITE_CHAT_GLOBAL_POR_MINUTO` | `60` | Consultas por minuto a `/api/chat` entre todas las IP juntas; protege la cuota de Gemini aunque se falsee `X-Forwarded-For`. `0` lo desactiva |
| `LIMITE_ADMIN_FALLOS_POR_MINUTO` | `10` | Claves de administrador incorrectas por minuto, contadas en conjunto; pasado el tope responden 429. La clave correcta nunca se bloquea |
| `LIMITE_CHAT_POR_MINUTO` | `30` | Consultas por minuto y por IP en `/api/chat`; al excederlas responde 429 con `Retry-After`. `0` lo desactiva |
