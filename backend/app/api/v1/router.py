from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import auth, conversations, health, home, languages, users

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(languages.router)
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(home.router)
api_router.include_router(conversations.router)
