FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1

WORKDIR /srv
COPY pyproject.toml README.md ./
COPY app/ app/
RUN pip install .
COPY data/corpus/ data/corpus/

# Usuario sin privilegios; data/chroma debe ser suyo para poder indexar
RUN useradd --create-home app && mkdir -p data/chroma && chown -R app:app data
USER app

# Los PDF no están en Git: Render los entrega como archivos secretos en /etc/secrets y se
# copian a data/corpus antes de indexar. El disco de Render es efímero: se reindexa en cada
# arranque (9 fragmentos). Si la ingesta falla (cuota, red, faltan PDF), el servicio arranca
# igual y /api/chat responde 503 hasta reindexar.
CMD ["sh", "-c", "cp /etc/secrets/*.pdf data/corpus/ 2>/dev/null || true; python -m app.cli ingest || echo 'La ingesta falló; el servicio arranca sin índice' >&2; exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
