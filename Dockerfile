# La imagen se fija por digest; Dependabot (docker) propone el nuevo cuando cambia
FROM python:3.15-slim@sha256:0f67aa500f18586fe4e9bb124c4431661e28e5254fddab76027fc8b8fc751b8a

ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1

WORKDIR /srv
COPY pyproject.toml README.md ./
COPY app/ app/
RUN pip install .
COPY data/corpus/ data/corpus/

# Usuario sin privilegios; data/chroma debe ser suyo para poder indexar
RUN useradd --create-home app && mkdir -p data/chroma && chown -R app:app data
USER app

# El disco de Render es efímero: se reindexa en cada arranque (9 fragmentos). Si la ingesta
# falla (cuota, red), el servicio arranca igual y /api/chat responde 503 hasta reindexar.
CMD ["sh", "-c", "python -m app.cli ingest || echo 'La ingesta falló; el servicio arranca sin índice' >&2; exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
