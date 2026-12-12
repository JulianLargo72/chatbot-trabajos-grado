# API de chat

Documentación interactiva en `/docs` (Swagger). Otras rutas: `GET /health` y `POST /api/admin/ingest`.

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
