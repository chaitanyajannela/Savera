# Stage 1: Build unified Expo Web frontend bundle
FROM node:22-bookworm-slim AS web-builder
WORKDIR /build/mobile

COPY mobile/package*.json ./
RUN npm ci

COPY mobile/ ./
RUN npx expo export --platform web --output-dir /build/web_dist --clear

# Stage 2: FastAPI backend + Offline AI Speech/MT Pipeline + Unified Web SPA
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=7860 \
    HOME=/app \
    HF_HOME=/app/backend/.model_cache/hf \
    MODEL_CACHE_DIR=/app/backend/.model_cache \
    LOCAL_UPLOAD_DIR=/app/backend/uploads

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libsndfile1 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Create non-root user 1000 required by Hugging Face Spaces
RUN useradd -m -u 1000 user

WORKDIR /app
COPY --chown=1000:1000 backend/ /app/backend/
COPY --from=web-builder --chown=1000:1000 /build/web_dist /app/backend/web_dist

WORKDIR /app/backend
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir --extra-index-url https://download.pytorch.org/whl/cpu -r requirements.txt && \
    mkdir -p /app/backend/uploads /app/backend/.model_cache && \
    chmod +x /app/backend/start.sh && \
    chown -R 1000:1000 /app

USER user
EXPOSE 7860

CMD ["./start.sh"]
