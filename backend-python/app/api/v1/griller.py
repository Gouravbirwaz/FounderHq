import os
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

router = APIRouter(prefix="/griller", tags=["griller"])
bearer_scheme = HTTPBearer()

AGENTIC_SERVICE_URL = os.getenv("AGENTIC_SERVICE_URL", "http://agentic-service:8004")

async def _proxy(method: str, path: str, credentials: HTTPAuthorizationCredentials, json_body: dict = None):
    """Forward request to agentic-service and return response."""
    url = f"{AGENTIC_SERVICE_URL}{path}"
    headers = {"Authorization": f"Bearer {credentials.credentials}"}
    async with httpx.AsyncClient(timeout=60.0) as client:
        try:
            if method == "GET":
                resp = await client.get(url, headers=headers)
            else:
                resp = await client.post(url, json=json_body, headers=headers)
            
            if resp.status_code >= 400:
                try:
                    detail = resp.json().get("detail", resp.text)
                except Exception:
                    detail = resp.text
                raise HTTPException(status_code=resp.status_code, detail=detail)
            return resp.json()
        except httpx.RequestError as e:
            raise HTTPException(status_code=503, detail=f"Agentic service unavailable: {str(e)}")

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
