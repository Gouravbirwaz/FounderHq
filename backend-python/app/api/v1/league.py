import asyncio
import json
import os
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
import httpx
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.v1.companies import resolve_vault_document
from app.auth import create_access_token, get_current_user, require_roles
from app.database import get_sql_db
from app.models.company import Company
from app.models.user import User
from app.services import vault_service
from app.services.notification_service import notify_admins

router = APIRouter(tags=["Startup League Proxy"])


class AttachVaultDocumentRequest(BaseModel):
    doc_type: str
    vault_doc_id: str

LEAGUE_SERVICE_URL = os.getenv("LEAGUE_SERVICE_URL", "http://127.0.0.1:8005").rstrip("/")
_HOP_BY_HOP_HEADERS = {"host", "content-length", "transfer-encoding", "connection", "keep-alive"}


def _is_league_enabled() -> bool:
    return os.getenv("LEAGUE_ENABLED", "true").strip().lower() in ("1", "true", "yes", "on")


async def _forward_to_league(
    target_path: str,
    request: Request,
    override_auth_user: Optional[User] = None,
) -> Response:
    if not _is_league_enabled():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Startup League is not enabled.",
        )

    url = f"{LEAGUE_SERVICE_URL}{target_path}"
    body = await request.body()
    headers = {k: v for k, v in request.headers.items() if k.lower() not in _HOP_BY_HOP_HEADERS}
    if override_auth_user is not None:
        upstream_token = create_access_token(
            {
                "sub": str(override_auth_user.id),
                "email": getattr(override_auth_user, "email", None),
                "role": str(getattr(override_auth_user, "role", "founder")).lower(),
            }
        )
        headers["authorization"] = f"Bearer {upstream_token}"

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


def _schedule_admin_league_alert(user: User, company_name: str, entry_id: str) -> None:
    """Dispatch non-blocking admin notification when a startup submits a League entry."""
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return

    actor_name = getattr(user, "name", None) or getattr(user, "email", None) or "Founder"
    loop.create_task(
        notify_admins(
            title="New Startup League Verification Request",
            content=(
                f"{actor_name} submitted {company_name} for Startup League verification "
                f"(entry {entry_id[:8]})."
            ),
            notification_type="admin",
            link="/fundraise",
        )
    )


async def _sync_company_kyb_to_league(
    *,
    entry_id: str,
    company: Optional[Company],
    user: User,
) -> Optional[dict]:
    """Carry verified Company KYB and founder KYC flags into league-service."""
    kyb_verified = bool(company and str(getattr(company, "kyb_status", "")).lower() == "verified")
    kyc_verified = bool(
        (company and str(getattr(company, "kyc_status", "")).lower() == "verified")
        or bool(getattr(user, "kyc_verified", False))
    )
    if not kyb_verified and not kyc_verified:
        return None

    payload: dict = {}
    if kyb_verified:
        payload["kyb_passed"] = True
    if kyc_verified:
        payload["founder_kyc_passed"] = True

    service_token = create_access_token(
        {
            "sub": f"system:{user.id}",
            "email": getattr(user, "email", None),
            "role": "admin",
        }
    )
    try:
        async with httpx.AsyncClient() as client:
            sync_resp = await client.post(
                f"{LEAGUE_SERVICE_URL}/admin/league/entries/{entry_id}/verify-metrics",
                headers={"authorization": f"Bearer {service_token}"},
                json=payload,
                timeout=10.0,
            )
            if sync_resp.status_code == 200:
                return sync_resp.json()
    except Exception as exc:
        print(f"[League] Failed to sync canonical KYB/KYC for entry {entry_id}: {exc}")
    return None


@router.post("/league/entries")
async def upsert_league_entry(
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    if not _is_league_enabled():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Startup League is not enabled.",
        )

    raw_body = await request.body()
    try:
        body_json = json.loads(raw_body.decode("utf-8")) if raw_body else {}
    except Exception:
        body_json = {}

    headers = {k: v for k, v in request.headers.items() if k.lower() not in _HOP_BY_HOP_HEADERS}
    async with httpx.AsyncClient() as client:
        try:
            upstream = await client.post(
                f"{LEAGUE_SERVICE_URL}/league/entries",
                headers=headers,
                params=request.query_params,
                content=raw_body,
                timeout=20.0,
            )
        except httpx.HTTPError as exc:
            return JSONResponse(
                status_code=status.HTTP_502_BAD_GATEWAY,
                content={"detail": f"League service unreachable: {exc}"},
            )

    resp_headers = {
        k: v for k, v in upstream.headers.items() if k.lower() not in _HOP_BY_HOP_HEADERS
    }
    if upstream.status_code != 200:
        return Response(
            content=upstream.content,
            status_code=upstream.status_code,
            headers=resp_headers,
        )

    try:
        entry_data = upstream.json()
    except Exception:
        return Response(
            content=upstream.content,
            status_code=upstream.status_code,
            headers=resp_headers,
        )

    entry_id = str(entry_data.get("id") or "")
    company_id = str(body_json.get("company_id") or entry_data.get("company_id") or "")
    if entry_id and company_id:
        is_admin = str(getattr(user, "role", "")).lower() == "admin"
        company_query = db.query(Company).filter(Company.id == company_id)
        if not is_admin:
            company_query = company_query.filter(Company.owner_user_id == str(user.id))
        company = company_query.first()

        sync_res = await _sync_company_kyb_to_league(
            entry_id=entry_id,
            company=company,
            user=user,
        )
        if sync_res:
            if "eligibility_gates" in sync_res:
                entry_data["eligibility_gates"] = sync_res["eligibility_gates"]
            if "entry_status" in sync_res:
                entry_data["status"] = sync_res["entry_status"]
            if sync_res.get("eligibility_gates", {}).get("kyb_passed"):
                entry_data["kyb_verified"] = True
            if sync_res.get("eligibility_gates", {}).get("founder_kyc_passed"):
                entry_data["founder_kyc_verified"] = True

    if entry_id and bool(body_json.get("submit")) and not bool(body_json.get("withdraw")):
        company_name = str(entry_data.get("company_name") or body_json.get("company_name") or company_id or "Startup")
        _schedule_admin_league_alert(user, company_name, entry_id)

    return JSONResponse(content=entry_data, status_code=200)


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
async def proxy_league_admin(
    path: str,
    request: Request,
    admin: User = Depends(require_roles(["admin"])),
):
    return await _forward_to_league(f"/admin/league/{path}", request, override_auth_user=admin)
