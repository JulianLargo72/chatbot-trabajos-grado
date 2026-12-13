# Registro de cambios

Formato basado en *Keep a Changelog*; versiones con *SemVer*.

## [Sin publicar]

## [0.5.2] – 2026-12-13 · Cierre del Sprint 5

### Evaluaciones (HU15, HU16)
- HU15: clasificación de las 23 respuestas de cada sistema. Correctas: chatbot 87,0 % (20 de 23) y Gemini sin
  recuperación 26,1 % (6 de 23); sustentadas en el corpus: 100 % y 0 %. Criterios y motivo de cada decisión en
  `eval/reports/linea_base_20261212T230724_clasificacion.md`.
- HU16: prueba de usabilidad remota con dos estudiantes. SUS promedio 71,2 y 100 % de éxito en cuatro tareas;
  datos en `eval/usabilidad/` y reporte `usabilidad_20261213T160131`.

### Documentación
- `docs/api.md` cubre todas las rutas: `/health`, los códigos de respuesta de cada ruta (incluidos 429 por IP y
  global), el cuerpo de `/api/feedback` y las respuestas de las rutas de administración.
- `docs/despliegue.md`, `docs/evaluacion.md` y el README actualizados: tope global de consultas, arranque en
  frío de hasta minuto y medio, resultados de HU15, HU16 y HU17, y conteo de pruebas del frontend (174 de
  Vitest y 231 casos E2E).
- El README muestra una captura de la vista de administración.
- `docs/usabilidad.md` deja solo las cuatro tareas que se aplicaron (T1 a T4). El reporte de usabilidad
  omite la columna de tiempo cuando no se anotó.

### Corregido
- El aviso de `/admin` decía que las calificaciones se guardaban en el disco del servidor y se perdían al
  reiniciar; desde la 0.5.1 se guardan en Turso y el texto ahora lo dice.

## [0.5.1] – 2026-12-13 · Calificaciones en Turso y accesibilidad

### Calificaciones en Turso (HU14)
- Las calificaciones pasan de un archivo local a una base externa de Turso (plan gratuito, sin tarjeta):
  ya no se pierden cuando el disco efímero de Render se reinicia. Cliente propio sobre `httpx`, sin
  dependencias nuevas; la tabla se crea sola en la primera operación.
- Variables nuevas `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`, solo en `.env` y en Render; se rechaza una URL
  que no sea `libsql://` o `https://` y los logs ocultan el token. Sin ellas, calificar y consultar las
  calificaciones responden 503 (el chat no se afecta) y el arranque avisa.
- Se eliminan `CALIFICACIONES_DB` y el uso de `sqlite3`.

### Interfaz
- Accesibilidad: la región que anuncia la respuesta al lector de pantalla ya no lee el markdown sin
  procesar (los asteriscos y símbolos de formato); se convierte a texto plano antes de anunciarla.
- El aviso de arranque en frío dice «hasta un minuto y medio», que es lo que tarda Render más el modelo.
  No se agrega ningún ping para mantener el servicio despierto, para no gastar la cuota de Render.

## [0.5.0] – 2026-12-12 · Calificaciones, administración y evaluaciones del Sprint 5

### Evaluaciones del Sprint 5 (HU15, HU17)
- `python -m app.cli carga`: 10 consultas simultáneas al backend desplegado, con reporte de errores y tiempo
  promedio en `eval/reports/`. Primera tanda real: 10 de 10 sin errores, promedio 2,9 s.
- `python -m app.cli linea-base`: las 23 preguntas de la categoría A al chatbot y a Gemini sin recuperación,
  en las mismas condiciones, con reporte lado a lado. `linea-base-resumen` calcula los porcentajes de
  respuestas correctas, sustentadas y no sustentadas a partir de la clasificación hecha a mano.
- `python -m app.cli usabilidad`: puntaje SUS (promedio y por participante) y tasa de éxito de las tareas a
  partir de dos CSV que llena el asesor (HU16). La guía de tareas, el cuestionario y las plantillas están en
  `docs/usabilidad.md` y `eval/usabilidad/`.
- `httpx` pasa a ser dependencia de la aplicación (la usa la prueba de carga).

### Interfaz
- Logo institucional nuevo en el encabezado y favicon del Politécnico en la pestaña (`app/icon.png`).
- Se retiran la página `/creditos`, el enlace "Créditos" del pie y `public/ATRIBUCIONES.md`: el logo
  ya no es el archivo de Wikimedia Commons que pedía atribución.

### Calificaciones y administración (HU14)
- Cada respuesta tiene los botones Útil y No útil. Se guarda la pregunta, la respuesta, las fuentes y
  la valoración, sin datos personales.
- Página `/admin`: pide la clave de administrador (solo en memoria, enviada en la cabecera y nunca en la
  URL), muestra las calificaciones con su resumen y permite reindexar los documentos.
- Seguridad: tope global de consultas por minuto al chat (una IP inventada en `X-Forwarded-For` ya no
  agota la cuota de Gemini); la clave de administrador correcta nunca se bloquea por intentos ajenos y el
  arranque avisa si tiene menos de 32 caracteres; los correos y números de 7 o más dígitos se tapan antes
  de guardar una calificación; aviso de privacidad antes de calificar; solo se abren los enlaces de
  `poli.edu.co` que aparezcan en una respuesta.
- Backend: `POST /api/feedback` y `GET /api/admin/calificaciones`; `Cache-Control: no-store` en las
  respuestas administrativas y los logs ocultan las claves de Google y de administración.

## [0.4.1] – 2026-12-12 · Calidad, celular, seguridad y documentación

### Interfaz
- En celulares de poco alto (iPhone SE) el título y las tres preguntas de ejemplo se ven sin
  desplazar: se ocultan el párrafo y la frase introductoria con menos de 640 px de alto y 480 px de
  ancho. En pantallas más altas el párrafo se muestra, acortado. La lista conserva su nombre accesible.
- El encabezado del celular ocupa 8 px menos.
- Una prueba E2E comprueba que las tres preguntas caben sin desplazar en todos los dispositivos verticales.

### Seguridad y operación
- Límite de 30 consultas por minuto y por IP en `POST /api/chat` (`LIMITE_CHAT_POR_MINUTO`, 0 lo
  desactiva): responde 429 con `Retry-After`. La IP sale de `X-Forwarded-For` porque Render es un proxy.
  Una prueba confirma que 10 consultas simultáneas de una IP pasan.
- El CORS expone `Retry-After`: sin eso el navegador no podía leerlo entre Vercel y Render y una
  cuota agotada se mostraba como "no disponible".
- Encabezados de seguridad en el frontend: `Content-Security-Policy`, `X-Content-Type-Options`,
  `Referrer-Policy` y `Permissions-Policy`, con una prueba E2E que falla si algo se bloquea.
- Lighthouse CI en el flujo del frontend (accesibilidad y buenas prácticas, mínimo 95; el
  rendimiento solo avisa). Corrige un contraste de 4,01:1 en los enlaces de `/creditos`.
- La imagen base de Docker se fija por digest.

### Documentación
- README reescrito (de 300 a unas 120 líneas): qué es, captura, resultados, arquitectura (Mermaid),
  ejecución local, calidad, despliegue y estructura. El detalle por historia se movió a `docs/`
  (`ingesta-e-indice.md`, `evaluacion.md`, `api.md`, `decisiones.md`, `despliegue.md`) sin perder contenido.
- Insignias de Backend, Frontend, Verificación del despliegue y versión.

### Calidad del código
- Funciones del backend en español: `crear_app`, `obtener_configuracion`, `crear_llm`,
  `crear_modelo_embeddings`, `crear_divisor`, `crear_config_generacion`, `configurar_logging` y
  `exigir_clave_google`. `app.main:app` no cambia, así que el despliegue no se toca.
- `docs/convenciones.md` con las reglas de idioma, nombres, comentarios y docstrings.
- El frontend valida la respuesta del servidor con `esRespuestaChat` en vez de confiar en un `as`;
  una respuesta con otra forma se trata como error interno.
- Comentarios solo con su porqué, y los colores sueltos del CSS pasan a variables. Se corrigió el
  contraste del botón deshabilitado.
- `mypy` sobre `app/` (pre-commit y CI), ruff con `C90` y `RUF`, Prettier en CI, reglas `jsx-a11y`
  más estrictas y un job semanal de auditoría de dependencias.
- `npm run test:e2e:prod`: prueba de humo de Playwright contra la aplicación publicada.

### Corregido (celular)
- El botón del encabezado se leía "Nuevaconversación" en escritorio: en un contenedor flex se descarta el
  espacio entre el texto y el `span`. Se repone con `gap` y una prueba E2E mide la separación.
- La página ya no se desplaza como documento: solo `main` hace scroll (`html` y `body` sin overflow,
  `main` posicionado y con `overscroll-behavior: contain`). Antes la región viva, posicionada de
  forma absoluta sin ancestro, estiraba el documento (849 px en 568 px en el iPhone SE).
- El estado vacío empieza arriba: ya no se desplaza cuando no hay mensajes, y el desplazamiento usa
  `scrollTo` sobre `main` en lugar de `scrollIntoView`, que movía también la página.
- La respuesta nueva se alinea con el borde superior usando `offsetTop`: la animación de entrada del
  mensaje (`translateY`) hacía que quedara 6 px por encima.
- El desplazamiento de `main` es instantáneo. Un desplazamiento suave en curso no se cancela y,
  si el estudiante pulsaba "Nueva conversación" justo después de una respuesta, dejaba el estado
  vacío desplazado (reproducido en Linux con Playwright).
- En pantallas táctiles el teclado se cierra al enviar. El foco pasa a `main` en lugar de quedar en el `body`.
- Con el teclado abierto en Safari (iOS) la caja de escritura ya no queda tapada: `useAltoVisible`
  fija `--alto-visible` con `visualViewport`. El `viewport` declara `interactiveWidget: "resizes-content"`
  y `viewportFit: "cover"`, y el encabezado se compacta con menos de 500 px de alto y respeta las
  áreas seguras.
- El texto escrito antes de que la página hidrate ya no se pierde: el `textarea` dejó de ser controlado.

### Cambiado
- En pantallas táctiles (`pointer: coarse`) Enter hace salto de línea y se envía con el botón; en
  escritorio no cambia. La ayuda de teclado se oculta en esas pantallas.
- El botón Enviar pasa a **Detener** mientras se espera la respuesta; al detener se ofrece
  Reintentar. Antes la única salida era "Nueva conversación", que borra el historial.
- La atribución del logo salió del estado vacío y vive en la página `/creditos`, enlazada con
  "Créditos" en el pie. `frontend/public/ATRIBUCIONES.md` se mantiene.
- El backend acepta por CORS las vistas previas de Vercel del proyecto (`CORS_ORIGIN_REGEX`, con un valor
  por defecto limitado a este proyecto; vacío la desactiva).

### Agregado
- Pruebas E2E con Playwright en `frontend/e2e/` y job `E2E (Playwright)` en `frontend.yml`. Cubren
  7 dispositivos (escritorio, iPad Mini, iPhone SE, iPhone 15, Pixel 7, Galaxy S8 y celular
  horizontal) con la API simulada y respuestas reales del backend como datos de prueba, así que no
  consumen cuota de Gemini. Miden que la página no se desplace, que no haya scroll horizontal y que
  el estado vacío empiece arriba. Las invariantes que hoy fallan en celular (M1 y M2 del plan de
  calidad) quedan marcadas con `test.fail` hasta corregirlas.

## [0.4.0] – 2026-12-12 · Interfaz web y URL pública

### Agregado (integración continua)
- Integración continua con GitHub Actions: `backend.yml` (ruff, formato y `pytest --cov` con mínimo
  90 %) y `frontend.yml` (lint, tipos, `npm test` con mínimo 80 % y build). Corren en cada PR y en
  cada push a `main`.
- Dependabot semanal para pip y npm, y mensual para Docker y GitHub Actions.
- Plantilla de PR con la lista de verificación del proyecto.
- Script `npm run typecheck` en el frontend.

### Agregado (interfaz web, HU10 a HU12)
- Frontend en `frontend/` (Next.js 16, TypeScript): chat con historial de sesión, estado vacío con
  preguntas de ejemplo, Enter para enviar y Shift+Enter para salto de línea, respuestas en Markdown
  seguro (sin HTML crudo ni imágenes) y logo del Politécnico con su atribución (CC BY-SA 4.0).
- Fuentes con nombre legible y página en cada respuesta, y presentación distinta para
  `respondida`, `sin_informacion` y `fuera_de_dominio` (HU11).
- Indicador de carga, aviso de arranque ("Estamos activando el asistente…") y errores con
  Reintentar; el frontend despierta el backend al abrir la página (HU12).
- 77 pruebas del frontend con 98,97 % de cobertura de sentencias (mínimo 80 %).

### Agregado (despliegue, HU13)
- `Dockerfile` y blueprint `render.yaml` para el backend en Render; la ingesta se ejecuta en cada
  arranque y el servicio de chat se precalienta.
- Frontend en Vercel con `NEXT_PUBLIC_API_URL` apuntando al backend.
- Los dos PDF del corpus se versionan, porque Render construye la imagen desde Git.
- Flujo de cierre automatizado: `smoke.yml` verifica el servicio público después de cada push a
  `main` y `release.yml` comprueba las versiones y publica el release al subir una etiqueta `v*`.

### Corregido
- CORS: las cabeceras se conservan en los errores 500 y los orígenes de `CORS_ORIGINS` se normalizan.
- `/health` solo informa `indice_existe` cuando el índice tiene vectores; el 503 del servicio de chat
  no expone detalles internos.
- El tiempo de espera y los reintentos se aplican también a los embeddings; la cuota agotada de
  Gemini se distingue con `Retry-After`.

### Cambiado
- System Prompt v1.3: la identidad del asistente cubre a los estudiantes de todos los programas
  del Politécnico Grancolombiano y no solo a una facultad. Las reglas 1 a 6 no cambian.
  Antes de publicar se repite `eval-chat` (categorías B y C).

## [0.3.1] – 2026-12-09 · Corpus revisado

### Cambiado
- Corpus: se retira el manual de norma IEEE; quedan el formato de proyecto de grado y el formato
  de anteproyecto.
- Banco de preguntas v2.0 (`eval/banco_preguntas.json`): sin las preguntas del manual (antiguas
  D20 a D27) y con cuatro preguntas nuevas de los formatos (D20 a D23). Total: 33 preguntas
  (23 del dominio, 5 sin respuesta en el corpus, 5 fuera de dominio), de acuerdo con HU02.
- System Prompt v1.2: sin la regla de prioridad entre el formato institucional y el manual; los
  mensajes estándar ya no enumeran los documentos del corpus.
- Los reportes de evaluación de la v0.3.0 se retiran de `eval/reports/` y se reemplazan por los
  del corpus revisado: 2 documentos, 6 páginas, 9 fragmentos = 9 vectores; hit rate top-3
  **100 %** (23/23), @1 91,3 %, MRR 0,957 (umbral sugerido 0,66, se mantiene 0,67);
  `eval-chat` con el prompt v1.2: **5 de 5** en las categorías B y C.

### Agregado
- Registro de documentos `data/corpus/documentos.json` (`app/rag/registro.py`): nombre legible,
  versión y procedencia de cada PDF. Agregar o retirar un documento ya no requiere cambiar el código.
- La ingesta (CLI y `POST /api/admin/ingest`) informa los PDF sin entrada en el registro
  (`sin_registro`) y se detiene antes de tocar el índice si el registro no es válido (422 en la API).
- `crear_servicio_chat(settings)` arma el servicio de chat en un solo lugar (API y CLI).

## [0.3.0] – 2026-11-16 · Cierre de los Sprints 2 y 3

### Sprint 3 – Backend y orquestación (HU06 a HU09)
- `POST /api/chat`: respuesta, fuentes (documento, página y puntaje) y `tipo`
  (`respondida`, `sin_informacion`, `fuera_de_dominio`); 422 ante preguntas inválidas y 503 si Gemini
  o el índice no están disponibles; documentado en `/docs`.
- System Prompt versionado (`app/rag/prompts.py`, v1.1) y documentado en `docs/system_prompt.md`:
  respuestas solo con el contexto, citas en el texto, prioridad del formato institucional sobre el
  manual IEEE, mensajes estándar para «sin información» y «fuera de dominio».
- Protección contra respuestas no sustentadas: sin fragmentos sobre el umbral nunca se devuelve una
  respuesta generada.
- `python -m app.cli eval-chat`: categorías B y C del banco con Gemini → **5 de 5** y **5 de 5**.
- Comandos `preguntar` y `prompt`.

### Sprint 2 – Ingesta y recuperación (HU03 a HU05)
- Lectura de PDF con `pypdf`, limpieza de encabezados y pies repetidos, metadatos `file_name` y
  `page_label`; fragmentación con `SentenceSplitter` (512/64).
- Embeddings `gemini-embedding-001` e índice persistente en ChromaDB (coseno) con ingesta
  incremental por SHA-256, IDs deterministas y verificación fragmentos = vectores (36 = 36).
- `POST /api/admin/ingest` protegido con `X-Admin-Key`.
- Banco de 37 preguntas (`eval/banco_preguntas.json`) y `python -m app.cli eval`:
  hit rate top-3 **88,9 %** (meta 80 %), MRR 0,824; umbral de similitud calibrado en 0,67.

### Base (F0–F1)
- Estructura del proyecto, `pyproject.toml`, ruff, pytest, pre-commit, configuración con
  `pydantic-settings`, logging estructurado y `GET /health`.
