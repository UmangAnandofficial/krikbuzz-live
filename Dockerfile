# Use the default ui target for a clean build, or pass UI_SOURCE=prebuilt
# after running the production Vite build on a small development machine.
ARG UI_SOURCE=ui
FROM node:24-alpine AS ui
WORKDIR /site/frontend
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
COPY shared/ /site/shared/
RUN npm run build

FROM scratch AS prebuilt
COPY frontend/dist/ /site/frontend/dist/

FROM ${UI_SOURCE} AS web

# Assemble small code and static assets before copying them into the native runtime.
FROM scratch AS release
COPY --from=web /site/frontend/dist /frontend/dist
COPY backend/ /backend/
COPY docs/Krikbuzz.postman_collection.json /docs/
COPY shared/ /shared/

FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DB_PATH=/data/live.db MODEL_PATH=/weights/qwen.gguf CMAKE_BUILD_PARALLEL_LEVEL=2 PIP_NO_CACHE_DIR=1
RUN --mount=type=secret,id=ca_bundle,mode=0444 --mount=type=bind,source=backend/requirements.txt,target=/requirements.txt --mount=type=bind,source=backend/requirements-ai.txt,target=/requirements-ai.txt \
    set -eu; \
    if [ -f /run/secrets/ca_bundle ]; then export PIP_CERT=/run/secrets/ca_bundle; fi; \
    sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources; \
    apt-get -o Acquire::https::CaInfo="${PIP_CERT:-/etc/ssl/certs/ca-certificates.crt}" update; \
    apt-get -o Acquire::https::CaInfo="${PIP_CERT:-/etc/ssl/certs/ca-certificates.crt}" install -y --no-install-recommends g++ make libgomp1; \
    pip install -r /requirements.txt -r /requirements-ai.txt; \
    apt-get purge --auto-remove -y g++ make; \
    rm -rf /var/lib/apt/lists/*; \
    useradd --uid 10001 --create-home krikbuzz; \
    mkdir /data /weights; chown krikbuzz /data /weights; \
    python -c "import llama_cpp"
WORKDIR /site
COPY --from=release --chown=krikbuzz:krikbuzz / /site/
USER krikbuzz
EXPOSE 3000
CMD ["python", "-m", "backend.main"]
