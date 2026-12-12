# Chatbot de trabajos de grado (RAG)

[![Backend](https://github.com/JulianLargo72/chatbot-trabajos-grado/actions/workflows/backend.yml/badge.svg)](https://github.com/JulianLargo72/chatbot-trabajos-grado/actions/workflows/backend.yml) [![Frontend](https://github.com/JulianLargo72/chatbot-trabajos-grado/actions/workflows/frontend.yml/badge.svg)](https://github.com/JulianLargo72/chatbot-trabajos-grado/actions/workflows/frontend.yml)

Asistente conversacional que responde preguntas sobre las normas de presentación de trabajos de grado
(formato de proyecto de grado y formato de anteproyecto del Politécnico Grancolombiano). Usa *Retrieval-Augmented Generation*:
recupera fragmentos de los documentos oficiales y genera la respuesta con Gemini, citando documento y página.

> Estado: **v0.4.0 – interfaz web y URL pública**. Aplicación: https://chatbot-trabajos-grado-frontend.vercel.app · API: https://chatbot-trabajos-grado-api.onrender.com/docs (el servicio gratuito se duerme tras 15 min sin tráfico y la primera consulta puede tardar cerca de un minuto). Siguiente: Sprint 5, validación.

## Resultados

Cifras con el corpus revisado de la v0.3.1 (retrieval y comportamiento no cambian en la v0.4.0) (2 documentos, banco de 33 preguntas). Los resultados de la
v0.3.0 quedan en el [`CHANGELOG.md`](CHANGELOG.md).

| Historia | Criterio verificado | Resultado | Evidencia |
|---|---|---|---|
| HU03 Lectura y fragmentación | Documentos, páginas y fragmentos con metadatos | 2 documentos, 6 páginas, 9 fragmentos | `python -m app.cli ingest` |
| HU04 Embeddings e índice | Vectores = fragmentos; recarga sin reprocesar; actualización al añadir un PDF | 9 = 9; ingesta incremental por hash | `ingest`, `indice`, `POST /api/admin/ingest` |
| HU05 Calidad de recuperación | Hit rate top-3 ≥ 80 % y reporte | **100 %** (23/23), @1 91,3 %, MRR 0,957; umbral 0,67 (sugerido 0,66) | `eval/reports/hit_rate_20261209T212219_cs512.md` |
| HU06 API de chat | 200 con respuesta y fuentes; documentado en `/docs` | `POST /api/chat` | Swagger, `tests/integration/` |
| HU07 Fuentes | Documento y página de los fragmentos usados | Fuentes = contexto enviado al LLM | `tests/unit/test_chat_service.py` |
| HU08 Sin información | Mensaje estándar en las 5 preguntas B | **5 de 5** (System Prompt v1.2 y v1.3) | `eval/reports/comportamiento_20261209T212503.md`, `eval/reports/comportamiento_20261211T233936.md` |
| HU09 Fuera de dominio | Rechazo en las 5 preguntas C; prompt documentado | **5 de 5** | `docs/system_prompt.md` |
| HU10 Chat web | Preguntar y leer la respuesta en el navegador | Interfaz Next.js con historial de sesión | `frontend/`, `npm test` |
| HU11 Fuentes en pantalla | Documento y página visibles en cada respuesta | Etiqueta `nombre · p. X` | `frontend/components/` |
| HU12 Estados y errores | Carga, errores claros y Reintentar | Aviso a los ~8 s con el backend dormido | `frontend/lib/api.ts` |
| HU13 URL pública | Frontend y backend en la nube, sin instalar nada | Vercel + Render | URLs del encabezado, `/health` |

Pruebas: 140 del backend (cobertura 97,17 %, mínimo exigido 90 %, `pytest --cov`) y 77 del frontend
(98,97 % de sentencias, mínimo 80 %), con LLM y embeddings simulados. Ambas corren en GitHub Actions
en cada PR. Historial de cambios en [`CHANGELOG.md`](CHANGELOG.md).

## Arquitectura

Un solo proyecto Python (monolito modular). La ingesta y la API comparten configuración y módulos RAG.

| Capa | Carpeta | Responsabilidad |
|---|---|---|
| HTTP | `app/api/` | Rutas FastAPI (`/api/chat`, `/api/admin/ingest`, `/health`) |
| Lógica | `app/services/` | Orquestación de ingesta y de chat (reglas HU08/HU09) |
| Infraestructura RAG | `app/rag/` | Lectura de PDF, fragmentación, índice Chroma, recuperación, prompts |
| Configuración | `app/core/` | `Settings` (lee `.env`) y logging |
| Contratos | `app/schemas/` | Modelos Pydantic de solicitud y respuesta |

```
app/            código de la aplicación (api, services, rag, core, schemas)
data/corpus/    PDF oficiales y documentos.json
data/chroma/    índice vectorial persistente (no se versiona)
docs/           System Prompt documentado
eval/           banco de preguntas (JSON) y reportes de evaluación (reports/)
tests/          pruebas unitarias (unit/) y de integración (integration/)
```

## Requisitos

- Python 3.11, 3.12 o 3.13
- Clave de la API de Gemini (Google AI Studio)
- Git

## Instalación (Windows, PowerShell)

```powershell
git clone https://github.com/JulianLargo72/chatbot-trabajos-grado.git
cd chatbot-trabajos-grado

py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1          # si falla: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned

python -m pip install --upgrade pip
pip install -e ".[dev]"
pre-commit install

Copy-Item .env.example .env          # luego edita .env y pon tu GOOGLE_API_KEY
```

## Comandos

| Acción | Comando |
|---|---|
| Pruebas | `pytest` |
| Pruebas con cobertura | `pytest --cov` |
| Lint | `ruff check .` |
| Formato | `ruff format .` |
| Todos los hooks | `pre-commit run --all-files` |
| Verificar clave y modelos de Gemini | `python -m app.cli check` |
| API (desarrollo) | `uvicorn app.main:app --reload` → http://localhost:8000/docs |
| Ingesta incremental (fragmentos → embeddings → Chroma) | `python -m app.cli ingest` |
| Reconstruir el índice desde cero | `python -m app.cli ingest --reset` |
| Solo fragmentar (sin embeddings, no consume cuota) | `python -m app.cli ingest --solo-fragmentar --exportar eval/reports/fragmentos.jsonl` |
| Estado del índice (sin reprocesar) | `python -m app.cli indice` |
| Probar la recuperación | `python -m app.cli buscar "¿Cuántas palabras tiene el resumen?"` |
| Evaluación de la recuperación (hit rate, HU05) | `python -m app.cli eval` |
| Comportamiento con Gemini en las categorías B y C (HU08, HU09) | `python -m app.cli eval-chat` |
| … incluyendo preguntas del dominio por ID | `python -m app.cli eval-chat --ids D02 D14` |
| Ver el System Prompt vigente | `python -m app.cli prompt` |
| Consulta completa desde la terminal (1 embedding + 1 llamada al LLM) | `python -m app.cli preguntar "¿Cuál es la extensión máxima del resumen?"` |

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
  (`?reset=true` para reconstruir). Responde 401 con clave inválida, 409 si ya hay una ingesta en curso,
  422 si `documentos.json` no es válido y 503 si `ADMIN_API_KEY` no está configurada.
- **Puntaje de similitud:** el adaptador de Chroma de LlamaIndex devuelve `exp(-distancia)`; el sistema
  lo convierte a similitud coseno real (`1 + ln(puntaje)`) para que `SIMILARITY_THRESHOLD` sea interpretable.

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

## API de chat (HU06, HU07)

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

## Reglas de comportamiento (HU08, HU09)

El System Prompt está documentado en [`docs/system_prompt.md`](docs/system_prompt.md) (generado a partir de
`app/rag/prompts.py`; una prueba verifica que ambos coincidan). `python -m app.cli eval-chat` envía las
preguntas B y C del banco al chat completo con Gemini (10 consultas), compara el `tipo` obtenido con el
esperado y guarda `eval/reports/comportamiento_<fecha>.md` con las respuestas completas.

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

## Frontend (HU10, HU11, HU12)

Interfaz web de chat en `frontend/` (Next.js, App Router, TypeScript). Requiere Node 22.

```powershell
cd frontend
npm install
copy .env.example .env.local   # NEXT_PUBLIC_API_URL: URL del backend (por defecto http://localhost:8000)
npm run dev                    # http://localhost:3000
npm run lint ; npm run typecheck
npm test                       # Vitest con cobertura (mínimo 80 %)
npx playwright install chromium webkit   # una sola vez
npm run test:e2e               # E2E con Playwright en 7 dispositivos (la API se simula)
npm run test:e2e:prod -- --project=escritorio   # prueba de humo contra la aplicación publicada (consulta real)
```

`NEXT_PUBLIC_API_URL` es una URL pública, no un secreto: las claves viven solo en el backend.
El historial de la conversación se guarda en el `sessionStorage` del navegador y se borra al
cerrar la pestaña.

El encabezado muestra el logo oficial del Politécnico Grancolombiano
(`frontend/public/logo-politecnico-grancolombiano.png`), tomado de Wikimedia Commons con licencia
CC BY-SA 4.0. Va sobre una placa blanca para conservar sus colores sobre el azul del encabezado, y
la atribución aparece en la pantalla inicial y en `frontend/public/ATRIBUCIONES.md`.

## Flujo de trabajo con Git

- Rama principal: `main` (siempre estable).
- Una rama por historia: `feature/HU03-chunking`, `feature/HU04-indice`, …
- Commits convencionales: `feat:`, `fix:`, `test:`, `docs:`, `chore:`, `refactor:`.
- Antes de cada *merge*: `ruff` sin errores y `pytest` en verde.

## Operación

- Orden recomendado: `python -m app.cli check` → `python -m app.cli ingest` → `python -m app.cli eval` →
  `uvicorn app.main:app --reload`.
- Con la API en ejecución, reindexar con `POST /api/admin/ingest` (no con la CLI) para que el servicio de
  chat recargue el índice automáticamente.
- Plan gratuito de Gemini: cada consulta usa 1 embedding y 1 llamada al LLM; ante errores 429, usar
  `--pausa` en `eval` y `eval-chat`. Las pruebas automáticas no consumen cuota.

## Despliegue del backend en Render (HU13)

El backend se despliega como servicio web con Docker (`Dockerfile` y blueprint `render.yaml`). El comando de
arranque ejecuta primero `python -m app.cli ingest` y después `uvicorn` con un solo worker, porque el servicio
de chat vive en memoria por proceso. Se reindexa en cada arranque porque el disco del plan gratuito es
efímero y el corpus es pequeño (9 fragmentos, unos 2 s). Si la ingesta falla (cuota o red), queda un aviso
en el log y el servicio arranca igual: `/health` indica `indice_existe: false` y `/api/chat` responde 503
hasta que se reindexe con `POST /api/admin/ingest`. Al arrancar también se precalienta el servicio de chat.

Variables de entorno (se cargan en el panel de Render, no en el repositorio):

| Variable | Uso |
|---|---|
| `GOOGLE_API_KEY` | Clave de Gemini (obligatoria) |
| `ADMIN_API_KEY` | Protege `POST /api/admin/ingest`; sin ella el endpoint queda deshabilitado |
| `CORS_ORIGINS` | Orígenes permitidos del frontend, separados por comas (sin `*`) |
| `CORS_ORIGIN_REGEX` | Vistas previas de Vercel permitidas; por defecto solo las de este proyecto. Vacío la desactiva |
| `PORT` | Lo define Render; en local el valor por defecto es 8000 |

El resto de parámetros de la tabla de configuración también se pueden fijar como variables de entorno.
Los dos PDF de `data/corpus/` sí se versionan: Render construye la imagen desde Git y la ingesta los necesita.

Limitaciones del plan gratuito: el servicio se duerme tras 15 minutos sin tráfico y tarda cerca de un
minuto en despertar (incluye la reindexación); tiene 512 MB de memoria (en local el contenedor usó unos
200 MB tras una consulta).

Prueba local con Docker:

```powershell
docker build -t chatbot-backend .
docker run --rm -p 8000:8000 --env-file .env chatbot-backend
```

## Seguridad

La clave de Gemini va **solo** en `.env`, que está excluido en `.gitignore`. El hook `detect-private-key`
de pre-commit ayuda a evitar subir secretos por error.

## Decisiones técnicas

| Decisión | Elección | Motivo |
|---|---|---|
| Arquitectura | Monolito modular | Una configuración y un mismo modelo de embeddings en ingesta y consulta |
| Orquestación | LlamaIndex | Lectura, fragmentación, índice y recuperación integrados |
| Base vectorial | ChromaDB local persistente | Sin servidor adicional |
| LLM y embeddings | `gemini-3.5-flash-lite` + `gemini-embedding-001` (plan gratuito) | Configurables en `.env`. `gemini-2.5-flash` ya no se ofrece a usuarios nuevos y `gemini-3.8-flash` tiene ~20 solicitudes/día gratis; `text-embedding-004` fue retirado el 14-01-2026 |
| API | FastAPI | Documentación Swagger automática en `/docs` |
