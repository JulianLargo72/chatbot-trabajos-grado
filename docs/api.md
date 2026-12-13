# API de chat

Documentación interactiva en `/docs` (Swagger). Otras rutas: `GET /health`, `POST /api/feedback` y las administrativas `POST /api/admin/ingest` y `GET /api/admin/calificaciones`.

## Chat (HU06, HU07)

`POST /api/chat`

```json
// Solicitud
{ "pregunta": "¿Cuál es la extensión máxima del resumen?" }

// Respuesta 200
{
  "respuesta": "Según el formato institucional, el resumen tiene un máximo de 300 palabras…",
  "fuentes": [{ "documento": "Formato_Proyecto_de_Grado_ETIC_2026_limpio.pdf", "nombre": "Formato de proyecto de grado", "pagina": "1", "puntaje": 0.701 }],
  "tipo": "respondida"
}
```

- `tipo`: `respondida`, `sin_informacion` (HU08) o `fuera_de_dominio` (HU09).
- `fuentes`: exactamente los fragmentos enviados a Gemini como contexto (una por documento y página);
  vacía cuando no hay respuesta. `nombre` es el nombre legible del registro (`documentos.json`).
- Errores: 422 si la pregunta está vacía o supera 1000 caracteres (no consume cuota); 503 si Gemini no
  responde (timeout, cuota) o si el índice no existe.
- Flujo: recuperación top-k → filtro por `SIMILARITY_THRESHOLD` → Gemini con el System Prompt versionado
  (`app/rag/prompts.py`) → etiquetas `[SIN_INFORMACION]`/`[FUERA_DE_DOMINIO]` reemplazadas por mensajes
  estándar. Sin fragmentos relevantes nunca se devuelve una respuesta generada.

## Calificaciones (HU14)

`POST /api/feedback` guarda la valoración de una respuesta. Cuerpo: `pregunta` (3 a 1000 caracteres), `respuesta` (hasta 8000), `fuentes` (hasta 10), `tipo` y `util` (`true` o `false`). Responde 204. No acepta campos adicionales, no llama a Gemini y no guarda la IP ni otro dato del estudiante. Se limita a 10 por minuto y por IP (`LIMITE_CALIFICACIONES_POR_MINUTO`); al pasarse responde 429 con `Retry-After`.

Se guardan en SQLite (`CALIFICACIONES_DB`), hasta `CALIFICACIONES_MAX_FILAS` (5000): al superarlas se descartan las más antiguas. El disco gratuito de Render es efímero, así que se pierden cuando el servicio se duerme o se redespliega.

## Administración

Las rutas `/api/admin/*` exigen la cabecera `X-Admin-Key` con el valor de `ADMIN_API_KEY` (una clave larga y aleatoria, solo en las variables de Render y en el `.env` local).

- `POST /api/admin/ingest`: reindexa el corpus. Usa Gemini para los embeddings.
- `GET /api/admin/calificaciones?limite=50&desplazamiento=0`: calificaciones recientes primero, con el resumen de totales (`limite` de 1 a 100).

Protecciones: comparación de la clave en tiempo constante; tope global de 30 peticiones por minuto a estas rutas (`LIMITE_ADMIN_POR_MINUTO`), que no depende de la IP y por eso frena la fuerza bruta aunque se falsee `X-Forwarded-For`; respuestas con `Cache-Control: no-store`; sin `ADMIN_API_KEY` configurada responden 503. Los logs ocultan las claves de Google y de administración si aparecen en un mensaje.
