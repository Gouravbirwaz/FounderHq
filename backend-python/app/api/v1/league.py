import os
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
import httpx
from pydantic import BaseModel

from app.api.v1.companies import resolve_vault_document
from app.auth import get_current_user
from app.models.user import User
from app.services import vault_service

router = APIRouter(tags=["Startup League Proxy"])


class AttachVaultDocumentRequest(BaseModel):
    doc_type: str
    vault_doc_id: str

LEAGUE_SERVICE_URL = os.getenv("LEAGUE_SERVICE_URL", "http://127.0.0.1:8005").rstrip("/")
_HOP_BY_HOP_HEADERS = {"host", "content-length", "transfer-encoding", "connection", "keep-alive"}


def _is_league_enabled() -> bool:
    return os.getenv("LEAGUE_ENABLED", "true").strip().lower() in ("1", "true", "yes", "on")


async def _forward_to_league(target_path: str, request: Request) -> Response:
    if not _is_league_enabled():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Startup League is not enabled.",
        )

    url = f"{LEAGUE_SERVICE_URL}{target_path}"
    body = await request.body()
    headers = {k: v for k, v in request.headers.items() if k.lower() not in _HOP_BY_HOP_HEADERS}

    async with httpx.AsyncClient() as client:
        try:
            upstream = await client.request(
                method=request.method,
                url=url,
                headers=headers,
                params=request.query_params,
                content=body,
                timeout=20.0,
            )
            resp_headers = {
                k: v for k, v in upstream.headers.items() if k.lower() not in _HOP_BY_HOP_HEADERS
            }
            return Response(
                content=upstream.content,
                status_code=upstream.status_code,
                headers=resp_headers,
            )
        except httpx.HTTPError as exc:
            return JSONResponse(
                status_code=status.HTTP_502_BAD_GATEWAY,
                content={"detail": f"League service unreachable: {exc}"},
            )


@router.post("/league/entries/{entry_id}/attach-vault-document")
async def attach_vault_document_to_league(
    entry_id: str,
    body: AttachVaultDocumentRequest,
    request: Request,
    user: User = Depends(get_current_user),
):
    if not _is_league_enabled():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Startup League is not enabled.",
        )

    vdoc = await resolve_vault_document(
        body.vault_doc_id,
        user,
        action="link_league",
        details=f"Attached {body.doc_type} document ({body.vault_doc_id}) to Startup League entry {entry_id}",
    )
    try:
        file_bytes = vault_service.read_decrypted_file(
            vdoc.user_id,
            vdoc.encrypted_file_path,
            vdoc.sha256_hash,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Failed to read document from Secure Vault: {exc}",
        )

    url = f"{LEAGUE_SERVICE_URL}/league/entries/{entry_id}/documents"
    headers = {}
    auth_header = request.headers.get("authorization")
    if auth_header:
        headers["authorization"] = auth_header

    files = {
        "file": (
            vdoc.filename or "document.pdf",
            file_bytes,
            vdoc.mime_type or "application/pdf",
        )
    }
    data = {"doc_type": body.doc_type}

    async with httpx.AsyncClient() as client:
        try:
            upstream = await client.post(
                url,
                headers=headers,
                data=data,
                files=files,
                timeout=30.0,
            )
            resp_headers = {
                k: v for k, v in upstream.headers.items() if k.lower() not in _HOP_BY_HOP_HEADERS
            }
            return Response(
                content=upstream.content,
                status_code=upstream.status_code,
                headers=resp_headers,
            )
        except httpx.HTTPError as exc:
            return JSONResponse(
                status_code=status.HTTP_502_BAD_GATEWAY,
                content={"detail": f"League service unreachable: {exc}"},
            )


@router.api_route("/league/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
async def proxy_league_public(path: str, request: Request):
    return await _forward_to_league(f"/league/{path}", request)


@router.api_route("/admin/league/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
async def proxy_league_admin(path: str, request: Request):
    return await _forward_to_league(f"/admin/league/{path}", request)
