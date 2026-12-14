# Despliegue y operación

Aplicación: https://chatbot-trabajos-grado-frontend.vercel.app (Vercel) · API: https://chatbot-trabajos-grado-api.onrender.com (Render, plan gratuito).

## Frontend en Vercel

Se despliega desde `frontend/` en cada fusión a `main`. Cada rama y cada PR generan una vista previa; el
backend acepta por CORS las vistas previas de este proyecto (`CORS_ORIGIN_REGEX`). La única variable es
`NEXT_PUBLIC_API_URL` (la URL pública de la API; no es un secreto).

## Backend en Render (HU13)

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
| `ADMIN_API_KEY` | Protege las rutas `/api/admin/*` (reindexar y consultar calificaciones); sin ella responden 503 |
| `CORS_ORIGINS` | Orígenes permitidos del frontend, separados por comas (sin `*`) |
| `TURSO_DATABASE_URL` | URL de la base de Turso (`libsql://...`) donde se guardan las calificaciones |
| `TURSO_AUTH_TOKEN` | Token de esa base; solo en este panel y en el `.env` local |
| `CORS_ORIGIN_REGEX` | Vistas previas de Vercel permitidas; por defecto solo las de este proyecto. Vacío la desactiva |
| `LIMITE_CHAT_POR_MINUTO` | Consultas por minuto y por IP en `/api/chat` (30 por defecto; 0 lo desactiva) |
| `LIMITE_CHAT_GLOBAL_POR_MINUTO` | Consultas por minuto a `/api/chat` entre todas las IP (60 por defecto; 0 lo desactiva) |
| `PORT` | Lo define Render; en local el valor por defecto es 8000 |

El resto de parámetros de la tabla de configuración también se pueden fijar como variables de entorno.
Los dos PDF de `data/corpus/` sí se versionan: Render construye la imagen desde Git y la ingesta los necesita.

Limitaciones del plan gratuito: el servicio se duerme tras 15 minutos sin tráfico y tarda hasta un minuto
y medio en despertar (incluye la reindexación); tiene 512 MB de memoria (en local el contenedor usó unos
200 MB tras una consulta).

Prueba local con Docker:

```powershell
docker build -t chatbot-backend .
docker run --rm -p 8000:8000 --env-file .env chatbot-backend
```

## Seguridad

- **Frontend:** `next.config.ts` envía `Content-Security-Policy` (`connect-src` limitado al propio sitio y a
  la API; sin marcos ni `object`), `X-Content-Type-Options`, `Referrer-Policy` y `Permissions-Policy`.
  Una prueba E2E falla si la política bloquea algo en un recorrido completo.
- **Backend:** límite de consultas por IP para proteger la cuota de Gemini. Detrás del proxy de Render se toma
  la IP de `X-Forwarded-For`; quien la falsee esquiva el límite por IP, por eso hay además un tope global de consultas por minuto
  (`LIMITE_CHAT_GLOBAL_POR_MINUTO`) que protege la cuota de Gemini. El CORS expone `Retry-After`
  para que el navegador pueda leerlo.
- **Administración:** `/api/admin/*` exige `ADMIN_API_KEY` (de 32 caracteres o más, aleatoria, solo en las variables de
  Render; el arranque avisa si es más corta), con tope global de intentos incorrectos que nunca bloquea la clave
  correcta, comparación en tiempo constante y `Cache-Control: no-store`. Los logs
  ocultan las claves de Google, de administración y de Turso. Las calificaciones van en Turso por HTTPS (la URL
  `http://` se rechaza al arrancar), con los valores siempre como argumentos de la consulta y errores sin detalles internos.
- **Imagen Docker:** la base se fija por digest y Dependabot propone las actualizaciones.

## Verificación automática

Los flujos de `.github/workflows/` se ejecutan sin intervención:

| Flujo | Cuándo | Qué comprueba |
|---|---|---|
| Backend | PR y `main` | Ruff, formato, mypy y pytest con cobertura mínima de 90 % |
| Frontend | PR y `main` | Prettier, lint, tipos, pruebas con cobertura mínima de 80 %, build, Lighthouse (accesibilidad y buenas prácticas, mínimo 95) y E2E con Playwright (escritorio, iPad, iPhone y Android) |
| Verificación del despliegue | `main` | `/health` con índice y clave, CORS del frontend, frontend en línea y que las rutas de calificaciones respondan (422 sin cuerpo válido y 401 sin clave) sin escribir datos |
| Release | etiqueta `v*` | Versiones iguales en `pyproject.toml`, `app/__init__.py` y `package.json`, y release de GitHub |
| Auditoría de dependencias | semanal | `pip-audit` y `npm audit` |

`main` exige los tres checks (Backend, Frontend y E2E), un PR y no admite *force push*. Dependabot propone
actualizaciones semanales.

Después de fusionar, la prueba de humo contra la aplicación publicada (consulta real) se corre así:

```powershell
cd frontend
npm run test:e2e:prod -- --project=iphone-se --project=pixel-7 --project=escritorio
```

## Publicar una versión

El flujo *Release* corre al subir una etiqueta `v*` y compara su número con las versiones del código **en el
commit etiquetado**. Por eso la etiqueta se pone sobre el commit de esa versión y no sobre lo último de `main`.

1. PR `chore: versión X.Y.Z`: sube `pyproject.toml`, `app/__init__.py`, `frontend/package.json` y su lock, y deja
   en el CHANGELOG la sección `## [X.Y.Z]` (el flujo la usa como texto del release).
2. Fusionar el PR y, **antes de que entre otro**, etiquetar esa fusión. Comprobar con
   `git show <commit>:pyproject.toml` que dice `X.Y.Z`.
3. `git tag vX.Y.Z <commit>` y `git push origin vX.Y.Z` (nunca `git push --tags`).

Si la etiqueta quedó en un commit equivocado, *Release* falla con «Las versiones no coinciden con la etiqueta»
y no crea el release. Se borra con `git push origin --delete vX.Y.Z` y `git tag -d vX.Y.Z`, y se vuelve a poner
sobre el commit correcto. Si ya hay una versión posterior publicada, el release nuevo queda marcado como
«Latest»: se devuelve la marca con `gh release edit vX.Y.Z --latest` sobre la versión más reciente.

## Si algo falla en producción

1. Volver atrás con Git, que es lo habitual: `git revert -m 1 <fusión>` en una rama nueva, PR y fusión. Vercel y
   Render redesplegan solos.
2. También se puede volver a un despliegue anterior desde el panel de cada servicio mientras llega el PR.
3. Comprobar con `/health` y con la prueba de humo anterior.

## Arranque en frío

El servicio gratuito de Render se duerme tras 15 minutos sin tráfico. La primera consulta puede tardar hasta un
minuto y medio (reindexación incluida). El frontend despierta el servicio al cargar la página y avisa si la espera se
alarga.

## Operación en local

- Orden recomendado: `python -m app.cli check` → `python -m app.cli ingest` → `python -m app.cli eval` →
  `uvicorn app.main:app --reload`.
- Con la API en ejecución, reindexar con `POST /api/admin/ingest` (no con la CLI) para que el servicio de
  chat recargue el índice automáticamente.
- Plan gratuito de Gemini: cada consulta usa 1 embedding y 1 llamada al LLM; ante errores 429, usar
  `--pausa` en `eval` y `eval-chat`. Las pruebas automáticas no consumen cuota.
