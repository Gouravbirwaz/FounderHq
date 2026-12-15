import os
from typing import List, Optional

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field

router = APIRouter(prefix="/griller", tags=["griller"])
bearer_scheme = HTTPBearer()

_shared_client: Optional[httpx.AsyncClient] = None


def _get_client() -> httpx.AsyncClient:
    global _shared_client
    if _shared_client is None or _shared_client.is_closed:
        _shared_client = httpx.AsyncClient(
            limits=httpx.Limits(max_connections=32, max_keepalive_connections=16)
        )
    return _shared_client


def _normalize_local_urls(configured: str, fallback_port: int, service_host: str) -> List[str]:
    base = configured.rstrip("/")
    urls: List[str] = []
    if "localhost" in base:
        # Prefer 127.0.0.1 first on Windows to avoid IPv6 ::1 connection stalls
        urls.append(base.replace("localhost", "127.0.0.1"))
    urls.append(base)
    if service_host in base:
        loopback = f"http://127.0.0.1:{fallback_port}"
        if loopback not in urls:
            urls.append(loopback)
    return urls


def _agentic_urls() -> List[str]:
    configured = os.getenv("AGENTIC_SERVICE_URL", "http://127.0.0.1:8004")
    return _normalize_local_urls(configured, 8004, "agentic-service")


def _ai_gateway_urls() -> List[str]:
    configured = os.getenv("AI_GATEWAY_URL", "http://127.0.0.1:8006")
    return _normalize_local_urls(configured, 8006, "ai-gateway")


class GrillerSpeakRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    voice: str = Field(default="vikram", max_length=64)


async def _proxy(method: str, path: str, credentials: HTTPAuthorizationCredentials, json_body: dict = None):
    """Forward request to agentic-service with pooled HTTP and local fallback."""
    headers = {"Authorization": f"Bearer {credentials.credentials}"}
    client = _get_client()
    last_exc: Optional[Exception] = None
    for base in _agentic_urls():
        url = f"{base}{path}"
        try:
            if method == "GET":
                resp = await client.get(url, headers=headers, timeout=90.0)
            else:
                resp = await client.post(url, json=json_body, headers=headers, timeout=90.0)

            if resp.status_code >= 400:
                try:
                    detail = resp.json().get("detail", resp.text)
                except Exception:
                    detail = resp.text
                raise HTTPException(status_code=resp.status_code, detail=detail)
            return resp.json()
        except httpx.RequestError as e:
            last_exc = e
            continue
    raise HTTPException(status_code=503, detail=f"Agentic service unavailable: {str(last_exc)}")


@router.post("/start")
async def start_session(request: Request, credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)):
    body = await request.json()
    return await _proxy("POST", "/api/v1/griller/start", credentials, body)


@router.post("/{session_id}/respond")
async def respond_session(session_id: str, request: Request, credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)):
    body = await request.json()
    return await _proxy("POST", f"/api/v1/griller/{session_id}/respond", credentials, body)


@router.get("/{session_id}/stats")
async def get_session_stats(session_id: str, credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)):
    return await _proxy("GET", f"/api/v1/griller/{session_id}/stats", credentials)


@router.get("/audio/status")
async def griller_audio_status(credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)):
    last_exc: Optional[Exception] = None
    client = _get_client()
    for base in _ai_gateway_urls():
        try:
            resp = await client.get(f"{base}/api/v1/gateway/audio/status", timeout=8.0)
            if resp.status_code < 400:
                return resp.json()
            raise HTTPException(status_code=resp.status_code, detail=resp.text[:300])
        except httpx.RequestError as exc:
            last_exc = exc
            continue
    raise HTTPException(status_code=503, detail=f"AI Gateway audio unavailable: {last_exc}")


@router.post("/audio/transcribe")
async def griller_transcribe_audio(
    file: UploadFile = File(...),
    language: Optional[str] = Form(default="en"),
    prompt: Optional[str] = Form(default=None),
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
):
    raw_bytes = await file.read()
    files = {
        "file": (
            file.filename or "pitch.webm",
            raw_bytes,
            file.content_type or "audio/webm",
        )
    }
    data = {"language": language or "en"}
    if prompt:
        data["prompt"] = prompt

    last_exc: Optional[Exception] = None
    client = _get_client()
    for base in _ai_gateway_urls():
        try:
            resp = await client.post(
                f"{base}/api/v1/gateway/audio/transcribe",
                files=files,
                data=data,
                timeout=35.0,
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
    raise HTTPException(status_code=503, detail=f"AI Gateway audio unavailable: {last_exc}")


@router.post("/audio/speak")
async def griller_speak(
    body: GrillerSpeakRequest,
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
):
    last_exc: Optional[Exception] = None
    client = _get_client()
    for base in _ai_gateway_urls():
        try:
            resp = await client.post(
                f"{base}/api/v1/gateway/audio/speak",
                json={"text": body.text, "voice": body.voice},
                timeout=20.0,
            )
            if resp.status_code >= 400:
                try:
                    detail = resp.json().get("detail", resp.text)
                except Exception:
                    detail = resp.text
                raise HTTPException(status_code=resp.status_code, detail=detail)
            return Response(
                content=resp.content,
                media_type="audio/wav",
                headers={"Cache-Control": "no-store"},
            )
        except httpx.RequestError as exc:
            last_exc = exc
            continue
    raise HTTPException(status_code=503, detail=f"AI Gateway audio unavailable: {last_exc}")
