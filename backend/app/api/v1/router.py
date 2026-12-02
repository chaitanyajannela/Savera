from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import (
    auth,
    calls,
    contacts,
    conversations,
    health,
    home,
    languages,
    notifications,
    users,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(languages.router)
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(home.router)
api_router.include_router(contacts.router)
api_router.include_router(notifications.router)
api_router.include_router(conversations.router)
api_router.include_router(calls.router)
