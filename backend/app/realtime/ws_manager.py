from __future__ import annotations

import logging
import uuid
from collections import defaultdict
from collections.abc import Iterable
from typing import Any

from fastapi import WebSocket, WebSocketDisconnect

logger = logging.getLogger("savera.ws")


class ConnectionManager:
    """Manages active authenticated WebSocket connections per user."""

    def __init__(self) -> None:
        self._connections: dict[uuid.UUID, set[WebSocket]] = defaultdict(set)

    def connect(self, user_id: uuid.UUID, websocket: WebSocket) -> int:
        """Register an accepted WebSocket connection and return active socket count for user."""
        self._connections[user_id].add(websocket)
        return len(self._connections[user_id])

    def disconnect(self, user_id: uuid.UUID, websocket: WebSocket) -> int:
        """Remove a closed WebSocket connection and return remaining count for user."""
        sockets = self._connections.get(user_id)
        if not sockets:
            return 0
        sockets.discard(websocket)
        if not sockets:
            self._connections.pop(user_id, None)
            return 0
        return len(sockets)

    def is_user_connected(self, user_id: uuid.UUID) -> bool:
        return bool(self._connections.get(user_id))

    async def send_to_user(self, user_id: uuid.UUID, event: dict[str, Any]) -> bool:
        """Send an event payload to all active sockets of a single user."""
        sockets = list(self._connections.get(user_id, ()))
        if not sockets:
            return False

        delivered = False
        stale: list[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_json(event)
                delivered = True
            except (WebSocketDisconnect, RuntimeError, OSError, ConnectionError) as exc:
                logger.debug("Removing stale WebSocket for user %s: %s", user_id, exc)
                stale.append(ws)

        for ws in stale:
            self.disconnect(user_id, ws)
        return delivered

    async def broadcast_to_users(
        self,
        user_ids: Iterable[uuid.UUID],
        event: dict[str, Any],
        exclude_user_id: uuid.UUID | None = None,
    ) -> set[uuid.UUID]:
        """Broadcast an event to multiple users and return user IDs that received it live."""
        delivered_users: set[uuid.UUID] = set()
        for uid in set(user_ids):
            if exclude_user_id is not None and uid == exclude_user_id:
                continue
            if await self.send_to_user(uid, event):
                delivered_users.add(uid)
        return delivered_users


ws_manager = ConnectionManager()
