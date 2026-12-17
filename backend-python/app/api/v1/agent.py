import json
import os
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_sql_db
from app.models.user import User
from app.services.vendor_marketplace_service import is_paid_user

router = APIRouter(prefix="/agent", tags=["agent"])
bearer_scheme = HTTPBearer()

_shared_client: Optional[httpx.AsyncClient] = None


def _get_client() -> httpx.AsyncClient:
    global _shared_client
    if _shared_client is None or _shared_client.is_closed:
        _shared_client = httpx.AsyncClient(
            limits=httpx.Limits(max_connections=32, max_keepalive_connections=16)
        )
    return _shared_client


def _agentic_urls() -> List[str]:
    configured = os.getenv("AGENTIC_SERVICE_URL", "http://127.0.0.1:8004").rstrip("/")
    urls: List[str] = []
    if "localhost" in configured:
        urls.append(configured.replace("localhost", "127.0.0.1"))
    urls.append(configured)
    if "agentic-service" in configured:
        loopback = "http://127.0.0.1:8004"
        if loopback not in urls:
            urls.append(loopback)
    return urls


def _build_proxy_headers(
    credentials: HTTPAuthorizationCredentials,
    user: User,
    db: Session,
) -> Dict[str, str]:
    pro_flag = is_paid_user(user, db)
    credits_val = float(getattr(user, "call_credits", 0.0) or 0.0)
    return {
        "Authorization": f"Bearer {credentials.credentials}",
        "X-FounderHQ-Pro": "true" if pro_flag else "false",
        "X-FounderHQ-Credits": str(credits_val),
    }


async def _proxy(
    method: str,
    path: str,
    credentials: HTTPAuthorizationCredentials,
    user: User,
    db: Session,
    json_body: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    headers = _build_proxy_headers(credentials, user, db)
    client = _get_client()
    last_exc: Optional[Exception] = None
    for base in _agentic_urls():
        url = f"{base}/api/v1/ai/copilot{path}"
        try:
            resp = await client.request(
                method=method.upper(),
                url=url,
                headers=headers,
                json=json_body,
                timeout=120.0,
            )
            if resp.status_code >= 400:
                try:
                    detail = resp.json().get("detail", resp.text)
                except Exception:
                    detail = resp.text
                raise HTTPException(status_code=resp.status_code, detail=detail)
            return resp.json()
        except httpx.RequestError as exc:
            last_exc = exc
            continue
    raise HTTPException(status_code=503, detail=f"Agentic service unavailable: {str(last_exc)}")


@router.get("/catalog")
async def agent_catalog(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
):
    return await _proxy("GET", "/catalog", credentials, user, db)


@router.get("/sessions")
async def agent_list_sessions(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
):
    return await _proxy("GET", "/sessions", credentials, user, db)


@router.get("/sessions/{session_id}")
async def agent_get_session(
    session_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
):
    return await _proxy("GET", f"/sessions/{session_id}", credentials, user, db)


@router.delete("/sessions/{session_id}")
async def agent_delete_session(
    session_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
):
    return await _proxy("DELETE", f"/sessions/{session_id}", credentials, user, db)


class AgentChatBody(BaseModel):
    messages: List[Dict[str, Any]]
    tags: List[str] = Field(default_factory=list)
    session_id: Optional[str] = None


@router.post("/chat")
async def agent_chat(
    body: AgentChatBody,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
):
    return await _proxy("POST", "/chat", credentials, user, db, json_body=body.model_dump())


@router.post("/chat/stream")
async def agent_chat_stream(
    body: AgentChatBody,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
):
    headers = _build_proxy_headers(credentials, user, db)
    payload = body.model_dump()
    client = _get_client()

    # Open upstream stream before returning StreamingResponse so 4xx errors (e.g. 402 limit)
    # surface as proper HTTP status codes cleanly.
    chosen_stream = None
    last_exc: Optional[Exception] = None
    for base in _agentic_urls():
        url = f"{base}/api/v1/ai/copilot/chat/stream"
        try:
            cm = client.stream("POST", url, headers=headers, json=payload, timeout=180.0)
            resp = await cm.__aenter__()
            if resp.status_code >= 400:
                raw_body = (await resp.aread()).decode("utf-8", errors="replace")
                await cm.__aexit__(None, None, None)
                try:
                    detail = json.loads(raw_body).get("detail", raw_body)
                except Exception:
                    detail = raw_body
                raise HTTPException(status_code=resp.status_code, detail=detail)
            chosen_stream = (cm, resp)
            break
        except HTTPException:
            raise
        except httpx.RequestError as exc:
            last_exc = exc
            continue

    if chosen_stream is None:
        raise HTTPException(status_code=503, detail=f"Agentic service unavailable: {str(last_exc)}")

    cm, resp = chosen_stream

    async def sse_proxy():
        try:
            async for chunk in resp.aiter_bytes():
                if await request.is_disconnected():
                    break
                if chunk:
                    yield chunk
        finally:
            await cm.__aexit__(None, None, None)

    return StreamingResponse(
        sse_proxy(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


class AgentConfirmBody(BaseModel):
    payload_override: Optional[Dict[str, Any]] = None


@router.post("/actions/{action_id}/confirm")
async def agent_confirm_action(
    action_id: str,
    body: Optional[AgentConfirmBody] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
):
    res = await _proxy(
        "POST",
        f"/actions/{action_id}/confirm",
        credentials,
        user,
        db,
        json_body=body.model_dump() if body else None,
    )
    est_credits = float((res.get("action") or {}).get("estimated_credits") or 0.0)
    if est_credits > 0:
        current_credits = float(getattr(user, "call_credits", 0.0) or 0.0)
        user.call_credits = max(0.0, round(current_credits - est_credits, 2))
        await user.save()
        res["remaining_credits"] = user.call_credits
    return res


@router.post("/actions/{action_id}/cancel")
async def agent_cancel_action(
    action_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
):
    return await _proxy("POST", f"/actions/{action_id}/cancel", credentials, user, db)
