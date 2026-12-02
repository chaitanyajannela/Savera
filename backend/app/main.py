from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import SQLAlchemyError

from app.ai.registry import ai_registry, register_all_ai_providers
from app.api.v1.router import api_router
from app.api.v1.ws import router as ws_router
from app.core.config import BACKEND_DIR, get_settings
from app.core.database import AsyncSessionLocal
from app.core.redis import close_redis_client
from app.core.storage import read_upload_file
from app.services.demo_seed import ensure_demo_profiles

logger = logging.getLogger("savera.app")


def _warmup_translation_models() -> None:
    register_all_ai_providers()
    mt_provider = ai_registry.get_mt("nllb")
    ensure_loaded = getattr(mt_provider, "_ensure_loaded", None)
    if callable(ensure_loaded):
        ensure_loaded()
    vad_provider = ai_registry.get_vad("silero")
    vad_loaded = getattr(vad_provider, "_ensure_loaded", None)
    if callable(vad_loaded):
        vad_loaded()


async def _startup_warmup_and_seed() -> None:
    settings = get_settings()
    try:
        await asyncio.to_thread(_warmup_translation_models)
    except (RuntimeError, ValueError, OSError) as exc:
        logger.warning("Background AI warmup skipped: %s", exc)

    if settings.app_env == "development" and settings.enable_demo_profiles:
        try:
            async with AsyncSessionLocal() as session:
                await ensure_demo_profiles(session)
        except (SQLAlchemyError, RuntimeError, OSError) as exc:
            logger.warning("Demo profile seed skipped during startup: %s", exc)


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    Path(settings.local_upload_dir).mkdir(parents=True, exist_ok=True)
    warmup_task: asyncio.Task[None] | None = None
    if settings.app_env != "test":
        warmup_task = asyncio.create_task(_startup_warmup_and_seed())
    try:
        yield
    finally:
        if warmup_task is not None and not warmup_task.done():
            warmup_task.cancel()
        await close_redis_client()


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application with optional unified web frontend."""
    settings = get_settings()
    settings.validate_production_secrets()
    app = FastAPI(
        title="SAVERA API",
        version="0.1.0",
        description="Different Languages. One Conversation. Private multilingual messaging and calling backend.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Accept"],
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        if settings.security_headers_enabled:
            response.headers.setdefault("X-Content-Type-Options", "nosniff")
            response.headers.setdefault("X-Frame-Options", "DENY")
            response.headers.setdefault("Referrer-Policy", "no-referrer")
            response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
            response.headers.setdefault(
                "Permissions-Policy", "geolocation=(), payment=(), usb=()"
            )
            if request.url.path.startswith((settings.api_v1_prefix, "/uploads/")):
                response.headers.setdefault("Cache-Control", "private, no-store")
        return response

    upload_dir = Path(settings.local_upload_dir)
    upload_dir.mkdir(parents=True, exist_ok=True)

    @app.get("/uploads/{file_path:path}", include_in_schema=False)
    async def serve_encrypted_upload(file_path: str, request: Request) -> Response:
        raw_bytes, media_type = read_upload_file(file_path)
        total = len(raw_bytes)
        range_header = request.headers.get("range")
        if range_header and range_header.startswith("bytes=") and total > 0:
            spec = range_header[len("bytes=") :].split(",", 1)[0].strip()
            parts = spec.split("-", 1)
            if len(parts) == 2 and (parts[0] or parts[1]):
                try:
                    start = int(parts[0]) if parts[0] else max(0, total - int(parts[1]))
                    end = int(parts[1]) if parts[0] and parts[1] else total - 1
                except ValueError:
                    start, end = 0, total - 1
                if 0 <= start <= end < total:
                    chunk = raw_bytes[start : end + 1]
                    return Response(
                        content=chunk,
                        status_code=206,
                        media_type=media_type,
                        headers={
                            "Content-Range": f"bytes {start}-{end}/{total}",
                            "Accept-Ranges": "bytes",
                            "Content-Length": str(len(chunk)),
                        },
                    )
        return Response(
            content=raw_bytes,
            media_type=media_type,
            headers={"Accept-Ranges": "bytes"},
        )

    app.include_router(api_router, prefix=settings.api_v1_prefix)
    app.include_router(ws_router)

    @app.get("/api", tags=["Root"])
    async def api_info() -> dict[str, str]:
        return {
            "service": settings.app_name,
            "tagline": "Different Languages. One Conversation.",
            "health": f"{settings.api_v1_prefix}/health",
            "docs": "/docs",
        }

    web_dist_dir = BACKEND_DIR / "web_dist"
    expo_static_dir = web_dist_dir / "_expo"
    if expo_static_dir.is_dir():
        app.mount("/_expo", StaticFiles(directory=str(expo_static_dir)), name="web-expo")

    assets_dir = web_dist_dir / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="web-assets")

    @app.api_route("/", methods=["GET", "HEAD"], tags=["Root"], response_model=None)
    async def root(request: Request):
        accept = request.headers.get("accept", "")
        index_html = web_dist_dir / "index.html"
        if settings.app_env != "test" and index_html.is_file() and "text/html" in accept:
            return FileResponse(index_html)
        return JSONResponse(
            {
                "service": settings.app_name,
                "tagline": "Different Languages. One Conversation.",
                "health": f"{settings.api_v1_prefix}/health",
                "docs": "/docs",
            }
        )

    @app.get("/{spa_path:path}", include_in_schema=False)
    async def spa_fallback(spa_path: str):
        if spa_path.startswith(("api/", "ws/", "docs", "openapi.json", "redoc", "uploads/")):
            raise HTTPException(status_code=404, detail="Not Found")

        if settings.app_env != "test" and web_dist_dir.is_dir():
            resolved_root = web_dist_dir.resolve()
            candidate = (web_dist_dir / spa_path).resolve()
            if candidate.is_relative_to(resolved_root) and candidate.is_file():
                return FileResponse(candidate)

            html_candidate = (web_dist_dir / f"{spa_path}.html").resolve()
            if html_candidate.is_relative_to(resolved_root) and html_candidate.is_file():
                return FileResponse(html_candidate)

            index_html = web_dist_dir / "index.html"
            if index_html.is_file():
                return FileResponse(index_html)

        raise HTTPException(status_code=404, detail="Not Found")

    return app


app = create_app()
