# Chatbot de trabajos de grado (RAG)

[![Backend](https://github.com/JulianLargo72/chatbot-trabajos-grado/actions/workflows/backend.yml/badge.svg)](https://github.com/JulianLargo72/chatbot-trabajos-grado/actions/workflows/backend.yml)
[![Frontend](https://github.com/JulianLargo72/chatbot-trabajos-grado/actions/workflows/frontend.yml/badge.svg)](https://github.com/JulianLargo72/chatbot-trabajos-grado/actions/workflows/frontend.yml)
[![Verificación del despliegue](https://github.com/JulianLargo72/chatbot-trabajos-grado/actions/workflows/smoke.yml/badge.svg)](https://github.com/JulianLargo72/chatbot-trabajos-grado/actions/workflows/smoke.yml)
[![Versión](https://img.shields.io/github/v/release/JulianLargo72/chatbot-trabajos-grado)](https://github.com/JulianLargo72/chatbot-trabajos-grado/releases)

Asistente que responde preguntas sobre cómo elaborar el trabajo de grado a partir de los documentos oficiales
del Politécnico Grancolombiano (formato de proyecto de grado y formato de anteproyecto). Recupera los
fragmentos relevantes, genera la respuesta con Gemini y cita documento y página. Si la información no está en
los documentos, lo dice en lugar de inventarla.

**Aplicación:** https://chatbot-trabajos-grado-frontend.vercel.app · **API:** https://chatbot-trabajos-grado-api.onrender.com/docs

El servicio gratuito de Render se duerme tras 15 minutos sin tráfico: la primera consulta puede tardar hasta un minuto y medio.

<p>
  <img src="docs/img/interfaz-escritorio.png" alt="Interfaz en escritorio con una pregunta y su respuesta citada" width="62%">
  <img src="docs/img/interfaz-celular.png" alt="La misma interfaz en un celular" width="22%">
</p>

La vista `/admin`, protegida con la clave de administrador, muestra las calificaciones de los estudiantes (HU14) y
permite reindexar los documentos. Captura con datos de prueba:

<p>
  <img src="docs/img/administracion.png" alt="Vista de administración con el resumen de calificaciones útiles y no útiles y la lista de preguntas calificadas" width="70%">
</p>

## Resultados

Corpus de 2 documentos y banco de 33 preguntas (23 del dominio, 5 sin información en el corpus y 5 fuera de dominio).

| Historia | Criterio | Resultado | Evidencia |
|---|---|---|---|
| HU03 Fragmentación | Documentos, páginas y fragmentos con metadatos | 2 documentos, 6 páginas, 9 fragmentos | `python -m app.cli ingest` |
| HU04 Índice | Vectores = fragmentos; ingesta incremental | 9 = 9 | `python -m app.cli indice` |
| HU05 Recuperación | Hit rate top-3 ≥ 80 % | **100 %** (23/23), MRR 0,957 | [`hit_rate_20261209T212219_cs512.md`](eval/reports/hit_rate_20261209T212219_cs512.md) |
| HU06 y HU07 API y fuentes | Respuesta con documento y página | `POST /api/chat` | [`docs/api.md`](docs/api.md) |
| HU08 Sin información | Mensaje estándar en las 5 preguntas B | **5 de 5** | [`comportamiento_20261211T233936.md`](eval/reports/comportamiento_20261211T233936.md) |
| HU09 Fuera de dominio | Rechazo en las 5 preguntas C | **5 de 5** | [`docs/system_prompt.md`](docs/system_prompt.md) |
| HU10 a HU12 Interfaz | Chat, fuentes visibles, carga y errores | Next.js con historial de sesión | `frontend/` |
| HU13 URL pública | Frontend y backend en la nube | Vercel y Render | enlaces de arriba |
| HU14 Calificación | Útil o no útil con pregunta, respuesta y fuentes (Turso); vista `/admin` con clave | `POST /api/feedback`, `Calificar.tsx` y `Admin.tsx` | [`docs/api.md`](docs/api.md) |
| HU15 Chatbot frente a Gemini sin RAG | Mismas 23 preguntas y condiciones; porcentajes por sistema | Correctas: chatbot **87,0 %** (20/23), Gemini 26,1 % (6/23). Sustentadas en el corpus: chatbot 100 %, Gemini 0 % | [`resumen`](eval/reports/linea_base_20261212T230724_resumen.md) y [`criterios`](eval/reports/linea_base_20261212T230724_clasificacion.md) |
| HU16 Usabilidad | ≥ 5 estudiantes, puntaje SUS promedio y tasa de éxito | SUS **71,2** y **100 %** de éxito en 4 tareas, con 2 estudiantes (menos de los 5 del criterio) | [`usabilidad_20261213T133832.md`](eval/reports/usabilidad_20261213T133832.md) |
| HU17 Concurrencia | 10 consultas simultáneas sin errores y tiempo promedio | **10 de 10**, promedio 2,9 s | [`carga_20261212T225732.md`](eval/reports/carga_20261212T225732.md) |

## Arquitectura

```mermaid
flowchart LR
    U[Estudiante] --> F["Frontend<br/>Next.js · Vercel"]
    F -->|"POST /api/chat"| B["Backend<br/>FastAPI · Render"]
    B --> C[("ChromaDB<br/>9 vectores")]
    B --> G["Gemini<br/>embeddings y respuesta"]
    B --> S[("Turso<br/>calificaciones")]
```

1. El backend convierte la pregunta en un vector (`gemini-embedding-001`).
2. Recupera los 3 fragmentos más parecidos de ChromaDB y descarta los de similitud menor a 0,67.
3. Gemini (`gemini-3.5-flash-lite`) recibe la pregunta y los fragmentos con el System Prompt versionado. El
   prompt le pide marcar las preguntas sin respuesta en el contexto y las que están fuera de dominio.
4. Esas marcas se reemplazan por mensajes estándar. Sin fragmentos relevantes nunca se devuelve una
   respuesta generada, aunque el modelo escriba una.
5. La respuesta vuelve con las fuentes: exactamente los fragmentos que recibió el modelo.

El índice se reconstruye en cada arranque, porque el disco gratuito de Render es efímero y el corpus es pequeño.
Las calificaciones (HU14) van en una base externa de Turso (plan gratuito, sin tarjeta), así que sobreviven a
los reinicios y redespliegues del servicio. Sin Turso configurado, el chat funciona igual y solo calificar responde 503.

## Ejecutarlo en local

Requisitos: Python 3.11 a 3.13, Node 22 y una clave de Gemini (Google AI Studio).

```powershell
# Backend
py -3.13 -m venv .venv ; .\.venv\Scripts\Activate.ps1
pip install -e ".[dev]" ; pre-commit install
Copy-Item .env.example .env          # pon tu GOOGLE_API_KEY
python -m app.cli ingest             # crea el índice
uvicorn app.main:app --reload        # http://localhost:8000/docs

# Frontend
cd frontend ; npm install
copy .env.example .env.local         # NEXT_PUBLIC_API_URL (por defecto http://localhost:8000)
npm run dev                          # http://localhost:3000
```

## Calidad

| Qué | Comando | Mínimo |
|---|---|---|
| Backend: lint, formato y tipos | `ruff check .` · `ruff format --check .` · `mypy` | sin errores |
| Backend: pruebas | `pytest --cov` (258, LLM, embeddings y Turso simulados) | 90 % de cobertura |
| Frontend: formato, lint y tipos | `npm run format:check` · `npm run lint` · `npm run typecheck` | sin errores |
| Frontend: pruebas | `npm test` (174, Vitest) | 80 % de sentencias |
| Frontend: E2E | `npm run test:e2e` (Playwright, 231 casos en 7 dispositivos, API simulada) | todas en verde |
| Producción | `npm run test:e2e:prod` (consulta real a la app publicada) | todas en verde |
| Evaluación | `python -m app.cli eval` · `python -m app.cli eval-chat` | ver Resultados |

Todo corre en GitHub Actions en cada PR; `main` exige los tres checks. Detalle en [`docs/despliegue.md`](docs/despliegue.md).

## Despliegue y operación

Vercel despliega `frontend/` y Render construye el `Dockerfile` en cada fusión a `main`; después un flujo
comprueba `/health`, el CORS y el frontend. Las claves viven solo en las variables de Render (`GOOGLE_API_KEY`,
`ADMIN_API_KEY`, `CORS_ORIGINS`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`); `ADMIN_API_KEY` debe ser larga y aleatoria; en Vercel solo `NEXT_PUBLIC_API_URL`, que es pública. Para volver atrás, un
`git revert` por PR. Pasos, variables y arranque en frío: [`docs/despliegue.md`](docs/despliegue.md).

## Estructura

```
app/              backend: api/ (rutas), services/ (ingesta y chat), rag/ (PDF, índice, prompts), core/, schemas/
data/corpus/      PDF oficiales y documentos.json (data/chroma, el índice, no se versiona)
eval/             banco de preguntas, datos de usabilidad y reportes de evaluación
tests/            pruebas unitarias e integración del backend
frontend/         Next.js: app/, components/, lib/, tests/ (Vitest) y e2e/ (Playwright)
docs/             documentación técnica
.github/          flujos de CI/CD y Dependabot
```

## Documentación

- [Convenciones del código](docs/convenciones.md)
- [Ingesta, corpus e índice vectorial](docs/ingesta-e-indice.md)
- [API](docs/api.md)
- [Evaluación](docs/evaluacion.md), [usabilidad con estudiantes](docs/usabilidad.md) y [System Prompt](docs/system_prompt.md)
- [Decisiones técnicas y configuración](docs/decisiones.md)
- [Despliegue y operación](docs/despliegue.md)
- [Historial de cambios](CHANGELOG.md)

## Seguridad

La clave de Gemini va solo en `.env` (excluido de Git) y en las variables de Render. El hook `detect-private-key`
de pre-commit ayuda a evitar subir secretos por error.
