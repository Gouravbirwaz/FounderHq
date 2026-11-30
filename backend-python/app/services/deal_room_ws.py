import asyncio
from datetime import datetime
import json
from typing import Any, Dict, Set

from fastapi import WebSocket, WebSocketDisconnect
from jose import JWTError, jwt

from app.auth import ALGORITHM, SECRET_KEY
from app.models.campaign import Campaign
from app.models.deal_room import DealRoom
from app.models.user import User


class DealRoomConnectionManager:
    """In-process WebSocket hub + per-campaign asyncio locks for live Deal Rooms."""

    def __init__(self) -> None:
        self._rooms: Dict[str, Set[WebSocket]] = {}
        self._meta: Dict[WebSocket, Dict[str, str]] = {}
        self._locks: Dict[str, asyncio.Lock] = {}

    def get_campaign_lock(self, campaign_id: str) -> asyncio.Lock:
        lock = self._locks.get(campaign_id)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[campaign_id] = lock
        return lock

    def active_count(self, campaign_id: str) -> int:
        return len(self._rooms.get(campaign_id, set()))

    async def connect(
        self,
        campaign_id: str,
        websocket: WebSocket,
        user_id: str,
        user_name: str,
        role: str,
    ) -> None:
        await websocket.accept()
        self._rooms.setdefault(campaign_id, set()).add(websocket)
        self._meta[websocket] = {
            "campaign_id": campaign_id,
            "user_id": user_id,
            "user_name": user_name,
            "role": role,
        }
        await self.broadcast(
            campaign_id,
            "presence_update",
            {
                "active_viewers": self.active_count(campaign_id),
                "actor_name": user_name,
                "action": "joined",
            },
        )

    async def disconnect(self, campaign_id: str, websocket: WebSocket) -> None:
        conns = self._rooms.get(campaign_id)
        meta = self._meta.pop(websocket, {})
        if conns and websocket in conns:
            conns.discard(websocket)
            if not conns:
                self._rooms.pop(campaign_id, None)
        if meta:
            await self.broadcast(
                campaign_id,
                "presence_update",
                {
                    "active_viewers": self.active_count(campaign_id),
                    "actor_name": meta.get("user_name", "Participant"),
                    "action": "left",
                },
            )

    async def broadcast(
        self,
        campaign_id: str,
        event_type: str,
        payload: Dict[str, Any],
    ) -> None:
        conns = list(self._rooms.get(campaign_id, set()))
        if not conns:
            return
        message = json.dumps(
            {
                "event": event_type,
                "campaign_id": campaign_id,
                "active_viewers": len(conns),
                "timestamp": datetime.utcnow().isoformat(),
                "payload": payload,
            }
        )
        dead: list[WebSocket] = []
        for ws in conns:
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            conns_set = self._rooms.get(campaign_id)
            if conns_set:
                conns_set.discard(ws)
            self._meta.pop(ws, None)


deal_room_ws_manager = DealRoomConnectionManager()


def get_campaign_lock(campaign_id: str) -> asyncio.Lock:
    return deal_room_ws_manager.get_campaign_lock(campaign_id)


async def broadcast_deal_room_event(
    campaign_id: str,
    event_type: str,
    payload: Dict[str, Any],
) -> None:
    await deal_room_ws_manager.broadcast(campaign_id, event_type, payload)


async def _authenticate_ws_user(token: str) -> User | None:
    if not token:
        return None
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
        email = payload.get("email")
        if not user_id:
            return None
        user = None
        try:
            user = await User.get(user_id)
        except Exception:
            user = None
        if not user and email:
            user = await User.find_one(User.email == email)
        return user
    except JWTError:
        return None
    except Exception:
        return None


async def deal_room_ws_endpoint(websocket: WebSocket, campaign_id: str) -> None:
    token = websocket.query_params.get("token", "")
    user = await _authenticate_ws_user(token)
    if not user:
        await websocket.close(code=4401)
        return

    campaign = await Campaign.get(campaign_id)
    if not campaign:
        await websocket.close(code=4404)
        return

    # Confidential Vault docs stay NDA-gated on REST endpoints; any authenticated
    # participant viewing the round may subscribe to live presence & pool telemetry.
    await deal_room_ws_manager.connect(
        campaign_id=campaign_id,
        websocket=websocket,
        user_id=str(user.id),
        user_name=user.name,
        role=getattr(user, "role", "founder"),
    )
    try:
        while True:
            raw = await websocket.receive_text()
            if raw == "ping":
                await websocket.send_text(json.dumps({"event": "pong", "active_viewers": deal_room_ws_manager.active_count(campaign_id)}))
    except WebSocketDisconnect:
        await deal_room_ws_manager.disconnect(campaign_id, websocket)
    except Exception:
        await deal_room_ws_manager.disconnect(campaign_id, websocket)
