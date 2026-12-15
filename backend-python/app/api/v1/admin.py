"""Unified Admin Control Centre API: real telemetry, audit logs, CSV exports, persisted settings,
live infrastructure health probes, and event-driven batch FCM + Email fan-out."""

import asyncio
import csv
from datetime import datetime
import html
import io
import os
import time
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
import httpx
import pika
from pydantic import BaseModel, Field
from sqlalchemy import text

from app.auth import create_access_token, require_roles
from app.database import SessionLocal, client as mongo_client, engine
from app.models.allocation import RoundAllocation
from app.models.broadcast_log import AdminBroadcastLog
from app.models.campaign import Campaign
from app.models.community import CommunityPost
from app.models.company import Company
from app.models.deal_room import DealRoom
from app.models.fundraise_application import FundraiseApplication
from app.models.fundraise_session import FundraiseSession
from app.models.huddle_booking import HuddleBooking
from app.models.platform_settings import PlatformSettings
from app.models.pledge import Pledge
from app.models.poc import POC
from app.models.safe_agreement import SafeAgreement
from app.models.session_watcher import SessionWatcher
from app.models.user import User
from app.models.vault_document import VaultDocument
from app.services.cache_service import cache_service
from app.services.email_service import BASE_TEMPLATE, send_direct_smtp
from app.services.fcm_service import FIREBASE_INIT, send_fcm_notification
from app.services.queue_publisher import RABBITMQ_URL, publish_batch_events

router = APIRouter(prefix="/admin", tags=["Admin Governance"])

LEAGUE_SERVICE_URL = os.getenv("LEAGUE_SERVICE_URL", "http://127.0.0.1:8005").rstrip("/")
NOTIFICATION_SERVICE_URL = os.getenv("NOTIFICATION_SERVICE_URL", "http://127.0.0.1:8002").rstrip("/")
HUDDLE_SERVICE_URL = os.getenv("HUDDLE_SERVICE_URL", "http://127.0.0.1:5001").rstrip("/")
FUNDRAISE_WS_URL = os.getenv("FUNDRAISE_WS_URL", "http://127.0.0.1:5002").rstrip("/")
RECOMMENDATION_SERVICE_URL = os.getenv("RECOMMENDATION_SERVICE_URL", "http://127.0.0.1:8003").rstrip("/")
AGENTIC_SERVICE_URL = os.getenv("AGENTIC_SERVICE_URL", "http://127.0.0.1:8004").rstrip("/")
AI_GATEWAY_URL = os.getenv("AI_GATEWAY_URL", "http://127.0.0.1:8006").rstrip("/")
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")


def _iso(val: Any) -> str:
    if isinstance(val, datetime):
        return val.isoformat()
    if isinstance(val, str) and val:
        return val
    return datetime.utcnow().isoformat()


async def _fetch_league_admin_entries(
    request: Optional[Request] = None,
    admin_user: Optional[User] = None,
) -> tuple[List[Dict[str, Any]], Optional[str]]:
    headers: Dict[str, str] = {}
    if admin_user is not None:
        tok = create_access_token(
            {
                "sub": str(admin_user.id),
                "email": getattr(admin_user, "email", None),
                "role": str(getattr(admin_user, "role", "admin")).lower(),
            }
        )
        headers["authorization"] = f"Bearer {tok}"
    elif request:
        auth_h = request.headers.get("authorization")
        if auth_h:
            headers["authorization"] = auth_h
    try:
        async with httpx.AsyncClient() as http:
            resp = await http.get(f"{LEAGUE_SERVICE_URL}/admin/league/entries", headers=headers, timeout=3.0)
            if resp.status_code == 200 and isinstance(resp.json(), list):
                return resp.json(), None
            return [], f"League service returned HTTP {resp.status_code}"
    except Exception as exc:
        print(f"[Admin] League service unreachable at {LEAGUE_SERVICE_URL}: {exc}")
        return [], f"League service unreachable ({LEAGUE_SERVICE_URL})"


# ──────────────────────────────────────────────────────────────────────────────
# 1. Real-Time Platform Overview Telemetry
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/overview")
async def get_admin_overview(
    request: Request,
    admin: User = Depends(require_roles(["admin"])),
):
    db = SessionLocal()
    try:
        users = db.query(User).all()
        companies = db.query(Company).all()
    finally:
        db.close()

    campaigns, allocations, deal_rooms, pitch_apps, pitch_sessions, huddles, pocs, posts, safes, vault_docs = await asyncio.gather(
        Campaign.find_all().to_list(),
        RoundAllocation.find(RoundAllocation.status != "cancelled").to_list(),
        DealRoom.find_all().to_list(),
        FundraiseApplication.find_all().to_list(),
        FundraiseSession.find_all().to_list(),
        HuddleBooking.find_all().count(),
        POC.find_all().count(),
        CommunityPost.find_all().count(),
        SafeAgreement.find_all().count(),
        VaultDocument.find_all().count(),
    )
    arena_entries, arena_error = await _fetch_league_admin_entries(request, admin_user=admin)

    pending_rounds = sum(1 for c in campaigns if c.status == "pending_approval")
    active_rounds = sum(1 for c in campaigns if c.status == "active")
    completed_rounds = sum(1 for c in campaigns if c.status == "completed")
    rolled_back_rounds = sum(1 for c in campaigns if c.status == "rolled_back")
    total_raised = sum(float(c.amount_raised or 0) for c in campaigns)
    escrow_held = sum(float(c.escrow_balance or 0) for c in campaigns)

    pending_wires = sum(1 for a in allocations if a.status == "funds_pending")
    pending_refunds = sum(1 for a in allocations if a.status == "refund_pending")
    total_committed = sum(float(a.amount or 0) for a in allocations)

    pending_apps = sum(1 for a in pitch_apps if a.status == "pending_review")
    live_sessions = sum(1 for s in pitch_sessions if s.status == "live")
    scheduled_sessions = sum(1 for s in pitch_sessions if s.status == "scheduled")

    pending_companies = sum(1 for co in companies if co.kyb_status in ("unverified", "pending"))
    verified_companies = sum(1 for co in companies if co.kyb_status == "verified")

    pending_arena = sum(1 for e in arena_entries if e.get("status") not in ("eligible", "withdrawn"))
    eligible_arena = sum(1 for e in arena_entries if e.get("status") == "eligible")

    activity = await _collect_audit_events(limit=12)

    return {
        "users": {
            "total": len(users),
            "vetted": sum(1 for u in users if getattr(u, "vetting_badge", False)),
            "kyc_verified": sum(1 for u in users if getattr(u, "kyc_verified", False)),
            "pro_subscribers": sum(1 for u in users if getattr(u, "is_pro", False)),
            "founders": sum(1 for u in users if getattr(u, "role", "founder") == "founder"),
            "investors": sum(1 for u in users if getattr(u, "role", "") == "investor"),
            "fcm_registered": sum(1 for u in users if bool(getattr(u, "fcm_token", None))),
        },
        "funding": {
            "total_rounds": len(campaigns),
            "pending_approval": pending_rounds,
            "active": active_rounds,
            "completed": completed_rounds,
            "rolled_back": rolled_back_rounds,
            "total_raised": round(total_raised, 2),
            "escrow_held": round(escrow_held, 2),
            "total_committed": round(total_committed, 2),
            "pending_wire_verifications": pending_wires,
            "pending_refunds": pending_refunds,
        },
        "companies": {
            "total": len(companies),
            "pending_kyb": pending_companies,
            "verified_kyb": verified_companies,
        },
        "fundraise_pitches": {
            "total_applications": len(pitch_apps),
            "pending_review": pending_apps,
            "scheduled_sessions": scheduled_sessions,
            "live_sessions": live_sessions,
            "total_sessions": len(pitch_sessions),
        },
        "arena_league": {
            "total_entries": len(arena_entries),
            "pending_review": pending_arena,
            "eligible_entries": eligible_arena,
            "service_reachable": arena_error is None,
            "error": arena_error,
        },
        "ecosystem": {
            "huddles": huddles,
            "pocs": pocs,
            "community_posts": posts,
            "safe_agreements": safes,
            "vault_documents": vault_docs,
        },
        "action_needed_count": pending_rounds + pending_wires + pending_refunds + pending_apps + pending_companies + pending_arena,
        "recent_activity": activity,
        "pending_applications_preview": [
            {
                "id": str(a.id),
                "company_name": a.company_name,
                "sector": a.sector,
                "funding_goal_hard_cap": a.funding_goal_hard_cap,
                "status": a.status,
            }
            for a in pitch_apps
            if a.status == "pending_review"
        ][:5],
        "pending_rounds_preview": [
            {
                "id": str(c.id),
                "company_name": c.company_name or c.title,
                "sector": c.sector,
                "funding_goal": c.funding_goal,
                "status": c.status,
            }
            for c in campaigns
            if c.status == "pending_approval"
        ][:5],
    }


# ──────────────────────────────────────────────────────────────────────────────
# 2. Real Audit Trail & CSV Exports
# ──────────────────────────────────────────────────────────────────────────────

async def _collect_audit_events(limit: int = 80, kind: str = "all") -> List[Dict[str, Any]]:
    events: List[Dict[str, Any]] = []

    if kind in ("all", "escrow", "compliance"):
        deal_rooms = await DealRoom.find_all().to_list()
        camp_map = {str(c.id): (c.company_name or c.title) for c in await Campaign.find_all().to_list()}
        for dr in deal_rooms:
            target_name = camp_map.get(dr.campaign_id, f"Campaign {dr.campaign_id[:8]}")
            for log in (dr.audit_logs or []):
                events.append({
                    "timestamp": _iso(log.get("timestamp")),
                    "event": str(log.get("action") or "Deal room activity"),
                    "operator": str(log.get("user_name") or "System"),
                    "target": target_name,
                    "type": "escrow",
                })

    if kind in ("all", "kyb", "compliance"):
        db = SessionLocal()
        try:
            companies = db.query(Company).order_by(Company.updated_at.desc()).limit(40).all()
            for co in companies:
                events.append({
                    "timestamp": _iso(co.verified_at or co.updated_at or co.created_at),
                    "event": f"Entity KYB {co.kyb_status.upper()} / KYC {co.kyc_status.upper()}",
                    "operator": co.verified_by or co.primary_contact_name,
                    "target": f"{co.company_name} ({co.cin_or_ein})",
                    "type": "kyb",
                })
        finally:
            db.close()

    if kind in ("all", "pitch", "compliance"):
        apps = await FundraiseApplication.find_all().sort("-updated_at").limit(30).to_list()
        for app in apps:
            events.append({
                "timestamp": _iso(app.updated_at or app.created_at),
                "event": f"Pitch slot {app.status.replace('_', ' ').upper()}",
                "operator": app.reviewed_by or "Founder Submission",
                "target": app.company_name,
                "type": "pitch",
            })

    if kind in ("all", "broadcast"):
        broadcasts = await AdminBroadcastLog.find_all().sort("-created_at").limit(30).to_list()
        for b in broadcasts:
            events.append({
                "timestamp": _iso(b.created_at),
                "event": f"Admin Dispatch ({'+'.join(b.channels).upper()}): {b.title}",
                "operator": b.dispatched_by_name,
                "target": f"{b.target_label} ({b.audience_count} users)",
                "type": "broadcast",
            })

    events.sort(key=lambda item: item["timestamp"], reverse=True)
    return events[:limit]


@router.get("/audit-logs")
async def get_admin_audit_logs(
    limit: int = Query(80, ge=1, le=300),
    kind: str = Query("all"),
    admin: User = Depends(require_roles(["admin"])),
):
    return await _collect_audit_events(limit=limit, kind=kind)


@router.get("/export/{kind}")
async def export_admin_csv(
    kind: Literal["finance", "compliance", "users", "companies", "broadcasts"],
    admin: User = Depends(require_roles(["admin"])),
):
    buf = io.StringIO()
    writer = csv.writer(buf)

    if kind == "finance":
        writer.writerow(["Allocation ID", "Campaign ID", "Investor", "Email", "Amount INR", "Equity %", "Method", "UTR / Payment Ref", "Status", "Refund Ref", "Created At"])
        allocs = await RoundAllocation.find_all().sort("-created_at").to_list()
        for a in allocs:
            writer.writerow([
                str(a.id), a.campaign_id, a.investor_name, a.investor_email,
                a.amount, a.equity_percentage, a.payment_method or "",
                a.utr_reference or a.razorpay_payment_id or "",
                a.status, a.refund_reference or "", _iso(a.created_at),
            ])
        filename = "founderhq-finance-escrow.csv"
    elif kind == "compliance":
        writer.writerow(["Timestamp", "Type", "Event", "Operator", "Target"])
        logs = await _collect_audit_events(limit=500, kind="all")
        for l in logs:
            writer.writerow([l["timestamp"], l["type"], l["event"], l["operator"], l["target"]])
        filename = "founderhq-compliance-audit.csv"
    elif kind == "users":
        writer.writerow(["ID", "Name", "Email", "Role", "Company", "Verified", "Vetted", "KYC", "KYB", "Pro", "FCM Token Registered", "Created At"])
        db = SessionLocal()
        try:
            for u in db.query(User).order_by(User.created_at.desc()).all():
                writer.writerow([
                    str(u.id), u.name, u.email, u.role, u.company or "",
                    u.is_verified, u.vetting_badge, u.kyc_verified, u.kyb_verified,
                    getattr(u, "is_pro", False), bool(getattr(u, "fcm_token", None)),
                    _iso(u.created_at),
                ])
        finally:
            db.close()
        filename = "founderhq-users.csv"
    elif kind == "companies":
        writer.writerow(["ID", "Company Name", "Legal Name", "CIN/EIN", "DPIIT", "Sector", "Primary Contact", "Email", "KYB Status", "KYC Status", "Created At"])
        db = SessionLocal()
        try:
            for co in db.query(Company).order_by(Company.created_at.desc()).all():
                writer.writerow([
                    co.id, co.company_name, co.legal_entity_name, co.cin_or_ein,
                    co.dpiit_number if co.dpiit_recognized else "No", co.sector,
                    co.primary_contact_name, co.primary_contact_email,
                    co.kyb_status, co.kyc_status, _iso(co.created_at),
                ])
        finally:
            db.close()
        filename = "founderhq-companies-kyb.csv"
    else:
        writer.writerow(["ID", "Timestamp", "Event Type", "Channels", "Title", "Target", "Audience Count", "FCM Sent", "Email Queued", "SMTP Fallback", "Dispatched By"])
        for b in await AdminBroadcastLog.find_all().sort("-created_at").to_list():
            writer.writerow([
                str(b.id), _iso(b.created_at), b.event_type, "+".join(b.channels),
                b.title, b.target_label, b.audience_count, b.fcm_sent,
                b.email_queued, b.email_smtp_fallback, b.dispatched_by_name,
            ])
        filename = "founderhq-broadcast-ledger.csv"

    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ──────────────────────────────────────────────────────────────────────────────
# 3. Persisted Platform Settings & Live Infrastructure Health Probe
# ──────────────────────────────────────────────────────────────────────────────

class PlatformSettingsUpdate(BaseModel):
    commission_rate: Optional[float] = Field(default=None, ge=0.0, le=25.0)
    kyb_required: Optional[bool] = None
    maintenance_mode: Optional[bool] = None
    payment_grace_days: Optional[int] = Field(default=None, ge=1, le=90)
    max_deal_room_window_days: Optional[int] = Field(default=None, ge=1, le=365)
    league_enabled_override: Optional[bool] = None


async def _get_or_create_settings() -> PlatformSettings:
    doc = await PlatformSettings.find_one(PlatformSettings.key == "global")
    if not doc:
        doc = PlatformSettings(key="global")
        await doc.insert()
    return doc


@router.get("/settings")
async def get_platform_settings(admin: User = Depends(require_roles(["admin"]))):
    s = await _get_or_create_settings()
    return {
        "commission_rate": s.commission_rate,
        "kyb_required": s.kyb_required,
        "maintenance_mode": s.maintenance_mode,
        "payment_grace_days": s.payment_grace_days,
        "max_deal_room_window_days": s.max_deal_room_window_days,
        "league_enabled_override": s.league_enabled_override,
        "updated_at": _iso(s.updated_at),
        "updated_by": s.updated_by,
    }


@router.put("/settings")
async def update_platform_settings(
    body: PlatformSettingsUpdate,
    admin: User = Depends(require_roles(["admin"])),
):
    s = await _get_or_create_settings()
    if body.commission_rate is not None:
        s.commission_rate = body.commission_rate
    if body.kyb_required is not None:
        s.kyb_required = body.kyb_required
    if body.maintenance_mode is not None:
        s.maintenance_mode = body.maintenance_mode
    if body.payment_grace_days is not None:
        s.payment_grace_days = body.payment_grace_days
    if body.max_deal_room_window_days is not None:
        s.max_deal_room_window_days = body.max_deal_room_window_days
    if body.league_enabled_override is not None:
        s.league_enabled_override = body.league_enabled_override
    s.updated_at = datetime.utcnow()
    s.updated_by = admin.name
    await s.save()
    return {
        "status": "saved",
        "commission_rate": s.commission_rate,
        "kyb_required": s.kyb_required,
        "maintenance_mode": s.maintenance_mode,
        "payment_grace_days": s.payment_grace_days,
        "max_deal_room_window_days": s.max_deal_room_window_days,
        "league_enabled_override": s.league_enabled_override,
        "updated_at": _iso(s.updated_at),
        "updated_by": s.updated_by,
    }


async def _probe_http(name: str, urls: List[str]) -> Dict[str, Any]:
    for url in urls:
        t0 = time.perf_counter()
        try:
            async with httpx.AsyncClient() as client:
                r = await client.get(url, timeout=1.8)
                ms = round((time.perf_counter() - t0) * 1000, 1)
                if r.status_code < 500:
                    return {"name": name, "status": "online", "latency_ms": ms, "detail": f"HTTP {r.status_code} ({url})"}
        except Exception:
            continue
    return {"name": name, "status": "offline", "latency_ms": None, "detail": f"Unreachable ({urls[0]})"}


def _probe_postgres() -> Dict[str, Any]:
    t0 = time.perf_counter()
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"name": "PostgreSQL", "status": "online", "latency_ms": round((time.perf_counter() - t0) * 1000, 1), "detail": "SQLAlchemy connected"}
    except Exception as exc:
        return {"name": "PostgreSQL", "status": "offline", "latency_ms": None, "detail": str(exc)[:120]}


def _probe_rabbitmq() -> Dict[str, Any]:
    t0 = time.perf_counter()
    try:
        params = pika.URLParameters(RABBITMQ_URL)
        params.socket_timeout = 1.5
        conn = pika.BlockingConnection(params)
        conn.close()
        return {"name": "RabbitMQ Broker", "status": "online", "latency_ms": round((time.perf_counter() - t0) * 1000, 1), "detail": "AMQP notification.exchange ready"}
    except Exception as exc:
        return {"name": "RabbitMQ Broker", "status": "offline", "latency_ms": None, "detail": str(exc)[:120]}


@router.get("/health-matrix")
async def get_health_matrix(admin: User = Depends(require_roles(["admin"]))):
    async def _probe_mongo() -> Dict[str, Any]:
        t0 = time.perf_counter()
        try:
            await mongo_client.admin.command("ping")
            return {"name": "MongoDB", "status": "online", "latency_ms": round((time.perf_counter() - t0) * 1000, 1), "detail": "Beanie/Motor connected"}
        except Exception as exc:
            return {"name": "MongoDB", "status": "offline", "latency_ms": None, "detail": str(exc)[:120]}

    async def _probe_redis() -> Dict[str, Any]:
        t0 = time.perf_counter()
        try:
            if cache_service and cache_service.client:
                await cache_service.client.ping()
                return {"name": "Redis Cache", "status": "online", "latency_ms": round((time.perf_counter() - t0) * 1000, 1), "detail": "Connected"}
            return {"name": "Redis Cache", "status": "offline", "latency_ms": None, "detail": "Client not initialized"}
        except Exception as exc:
            return {"name": "Redis Cache", "status": "offline", "latency_ms": None, "detail": str(exc)[:120]}

    FUNDRAISING_SERVICE_URL = os.getenv("FUNDRAISING_SERVICE_URL", "http://127.0.0.1:8007").rstrip("/")
    MARKET_SERVICE_URL = os.getenv("MARKET_SERVICE_URL", "http://127.0.0.1:8008").rstrip("/")

    mongo_res, redis_res, pg_res, rmq_res, notif_res, league_res, huddle_res, fws_res, rec_res, ag_res, gw_res, fund_res, mkt_res, ollama_res = await asyncio.gather(
        _probe_mongo(),
        _probe_redis(),
        asyncio.to_thread(_probe_postgres),
        asyncio.to_thread(_probe_rabbitmq),
        _probe_http("notification-service", [f"{NOTIFICATION_SERVICE_URL}/health", "http://127.0.0.1:8002/health"]),
        _probe_http("league-service", [f"{LEAGUE_SERVICE_URL}/health", "http://127.0.0.1:8005/health"]),
        _probe_http("huddle-service", [f"{HUDDLE_SERVICE_URL}/health", f"{HUDDLE_SERVICE_URL}/", "http://127.0.0.1:5001/health"]),
        _probe_http("fundraise-ws", [f"{FUNDRAISE_WS_URL}/health", f"{FUNDRAISE_WS_URL}/", "http://127.0.0.1:5002/health"]),
        _probe_http("recommendation-service", [f"{RECOMMENDATION_SERVICE_URL}/health", "http://127.0.0.1:8003/health"]),
        _probe_http("agentic-service", [f"{AGENTIC_SERVICE_URL}/health", "http://127.0.0.1:8004/health"]),
        _probe_http("ai-gateway", [f"{AI_GATEWAY_URL}/health", "http://127.0.0.1:8006/health"]),
        _probe_http("fundraising-service", [f"{FUNDRAISING_SERVICE_URL}/health", "http://127.0.0.1:8007/health"]),
        _probe_http("market-service", [f"{MARKET_SERVICE_URL}/health", "http://127.0.0.1:8008/health"]),
        _probe_http("ollama", [f"{OLLAMA_BASE_URL}/api/tags", "http://127.0.0.1:11434/api/tags"]),
    )

    fcm_res = {
        "name": "Firebase FCM Admin",
        "status": "online" if FIREBASE_INIT else "offline",
        "latency_ms": 0.0 if FIREBASE_INIT else None,
        "detail": "Service account initialized" if FIREBASE_INIT else "firebase-service-key.json missing",
    }

    return {
        "checked_at": datetime.utcnow().isoformat(),
        "datastores": [mongo_res, pg_res, redis_res, rmq_res, fcm_res],
        "microservices": [notif_res, league_res, huddle_res, fws_res, rec_res, ag_res, gw_res, fund_res, mkt_res, ollama_res],
    }


# ──────────────────────────────────────────────────────────────────────────────
# 4. Event-Driven Batch Notification Dispatch Studio (FCM + notification-service)
# ──────────────────────────────────────────────────────────────────────────────

class AdminNotificationDispatchRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=160)
    message: str = Field(..., min_length=2, max_length=4000)
    event_type: str = Field(default="general")
    target_mode: Literal[
        "specific_users",
        "segment",
        "event_campaign",
        "event_fundraise_session",
        "event_league_entry",
    ]
    user_ids: List[str] = Field(default_factory=list)
    segment: Optional[str] = Field(default="all")  # all | founders | investors | kyc_verified | pro_subscribers
    event_ref_id: Optional[str] = None
    channels: List[Literal["fcm", "email"]] = Field(..., min_length=1)
    link: Optional[str] = None


@router.get("/notifications/targets")
async def get_notification_targets(
    request: Request,
    admin: User = Depends(require_roles(["admin"])),
):
    db = SessionLocal()
    try:
        users = db.query(User).order_by(User.name.asc()).all()
    finally:
        db.close()

    campaigns, sessions = await asyncio.gather(
        Campaign.find_all().sort("-created_at").to_list(),
        FundraiseSession.find_all().sort("-scheduled_at").to_list(),
    )
    arena_entries, arena_error = await _fetch_league_admin_entries(request, admin_user=admin)

    return {
        "users": [
            {
                "id": str(u.id),
                "name": u.name,
                "email": u.email,
                "role": u.role,
                "company": u.company or "",
                "kyc_verified": bool(u.kyc_verified),
                "is_pro": bool(getattr(u, "is_pro", False)),
                "has_fcm_token": bool(getattr(u, "fcm_token", None)),
            }
            for u in users
        ],
        "campaigns": [
            {
                "id": str(c.id),
                "label": f"{c.company_name or c.title} ({c.status})",
                "status": c.status,
                "closing_date": _iso(c.closing_date or c.deadline),
            }
            for c in campaigns
        ],
        "pitch_sessions": [
            {
                "id": str(s.id),
                "label": f"{s.company_name} ({s.status})",
                "status": s.status,
            }
            for s in sessions
        ],
        "league_entries": [
            {
                "id": str(e.get("id")),
                "label": f"{e.get('company_name')} ({e.get('status')})",
                "status": e.get("status"),
            }
            for e in arena_entries
        ],
        "firebase_ready": FIREBASE_INIT,
    }


@router.get("/notifications/history")
async def get_notification_dispatch_history(
    limit: int = Query(40, ge=1, le=200),
    admin: User = Depends(require_roles(["admin"])),
):
    logs = await AdminBroadcastLog.find_all().sort("-created_at").limit(limit).to_list()
    # Also fetch live queue worker delivery logs written by notification-service if in same Mongo cluster
    worker_stats = {"queued": 0, "delivered": 0, "failed": 0}
    try:
        db = mongo_client[os.getenv("DB_NAME", "founderhq")]
        for st_name in ("queued", "delivered", "failed"):
            worker_stats[st_name] = await db["deliverylogs"].count_documents({"status": st_name})
    except Exception:
        pass

    return {
        "history": [
            {
                "id": str(l.id),
                "title": l.title,
                "message": l.message,
                "event_type": l.event_type,
                "target_mode": l.target_mode,
                "target_label": l.target_label,
                "channels": l.channels,
                "link": l.link,
                "audience_count": l.audience_count,
                "in_app_saved": l.in_app_saved,
                "fcm_sent": l.fcm_sent,
                "fcm_no_token": l.fcm_no_token,
                "email_queued": l.email_queued,
                "email_smtp_fallback": l.email_smtp_fallback,
                "failed_count": l.failed_count,
                "dispatched_by_name": l.dispatched_by_name,
                "created_at": _iso(l.created_at),
            }
            for l in logs
        ],
        "worker_delivery_stats": worker_stats,
    }


def _build_broadcast_email_html(title: str, message: str, event_type: str, link: Optional[str]) -> str:
    safe_title = html.escape(title)
    safe_body = html.escape(message).replace("\n", "<br/>")
    safe_tag = html.escape(event_type.replace("_", " ").upper())
    cta = ""
    if link:
        base_url = os.getenv("BASE_URL", "http://localhost:3000").rstrip("/")
        full_url = link if link.startswith("http") else f"{base_url}{link if link.startswith('/') else '/' + link}"
        cta = (
            f'<div style="margin-top:26px;text-align:center;">'
            f'<a href="{html.escape(full_url)}" class="btn">Open in FounderHQ</a></div>'
        )
    return (
        f'<span class="tag">{safe_tag}</span>'
        f"<h1>{safe_title}</h1>"
        f'<div class="data-card"><p style="margin:0;color:#e4e4e7;">{safe_body}</p></div>'
        f"{cta}"
    )


@router.post("/notifications/dispatch")
async def dispatch_admin_notifications(
    body: AdminNotificationDispatchRequest,
    request: Request,
    admin: User = Depends(require_roles(["admin"])),
):
    channels = list(dict.fromkeys(body.channels))
    target_user_ids: set[str] = set()
    target_label = "Specific Recipients"

    db = SessionLocal()
    try:
        all_users = db.query(User).all()
    finally:
        db.close()

    by_id = {str(u.id): u for u in all_users}

    if body.target_mode == "specific_users":
        if not body.user_ids:
            raise HTTPException(status_code=400, detail="Select at least one recipient user.")
        target_user_ids = {uid for uid in body.user_ids if uid in by_id}
        if not target_user_ids:
            raise HTTPException(status_code=404, detail="No valid recipient users matched.")
        if len(target_user_ids) == 1:
            only_u = by_id[next(iter(target_user_ids))]
            target_label = f"{only_u.name} ({only_u.email})"
        else:
            target_label = f"{len(target_user_ids)} Selected Users"

    elif body.target_mode == "segment":
        seg = (body.segment or "all").lower()
        seg_labels = {
            "all": "All Platform Users",
            "founders": "All Founders",
            "investors": "All Investors",
            "kyc_verified": "KYC-Verified Accounts",
            "pro_subscribers": "Pro & Scale Subscribers",
        }
        for u in all_users:
            if seg == "all":
                target_user_ids.add(str(u.id))
            elif seg == "founders" and getattr(u, "role", "founder") == "founder":
                target_user_ids.add(str(u.id))
            elif seg == "investors" and getattr(u, "role", "") == "investor":
                target_user_ids.add(str(u.id))
            elif seg == "kyc_verified" and bool(getattr(u, "kyc_verified", False)):
                target_user_ids.add(str(u.id))
            elif seg == "pro_subscribers" and bool(getattr(u, "is_pro", False)):
                target_user_ids.add(str(u.id))
        target_label = seg_labels.get(seg, f"Segment: {seg}")

    elif body.target_mode == "event_campaign":
        if not body.event_ref_id:
            raise HTTPException(status_code=400, detail="Select a fundraising round.")
        camp = await Campaign.get(body.event_ref_id)
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        if camp.owner_id:
            target_user_ids.add(str(camp.owner_id))
        for uid in (camp.interested_user_ids or []):
            target_user_ids.add(str(uid))
        dr = await DealRoom.find_one(DealRoom.campaign_id == str(camp.id))
        if dr:
            for uid in (dr.signed_ndas or []):
                target_user_ids.add(str(uid))
        for a in await RoundAllocation.find(RoundAllocation.campaign_id == str(camp.id)).to_list():
            if a.investor_id:
                target_user_ids.add(str(a.investor_id))
        target_label = f"Round: {camp.company_name or camp.title}"

    elif body.target_mode == "event_fundraise_session":
        if not body.event_ref_id:
            raise HTTPException(status_code=400, detail="Select a live pitch session.")
        sess = await FundraiseSession.get(body.event_ref_id)
        if not sess:
            raise HTTPException(status_code=404, detail="Fundraise session not found.")
        if sess.applicant_id:
            target_user_ids.add(str(sess.applicant_id))
        for w in await SessionWatcher.find(SessionWatcher.session_id == str(sess.id)).to_list():
            target_user_ids.add(str(w.user_id))
        for p in await Pledge.find(Pledge.session_id == str(sess.id)).to_list():
            target_user_ids.add(str(p.investor_id))
        target_label = f"Pitch Session: {sess.company_name}"

    elif body.target_mode == "event_league_entry":
        if not body.event_ref_id:
            raise HTTPException(status_code=400, detail="Select a Startup Arena entry.")
        entries = await _fetch_league_admin_entries(request)
        match = next((e for e in entries if str(e.get("id")) == body.event_ref_id), None)
        if not match:
            raise HTTPException(status_code=404, detail="Startup Arena entry not found.")
        if match.get("owner_user_id"):
            target_user_ids.add(str(match["owner_user_id"]))
        # Also include public feed backers / owners or profile if available
        try:
            async with httpx.AsyncClient() as http:
                prof = await http.get(
                    f"{LEAGUE_SERVICE_URL}/league/entries/{body.event_ref_id}/profile",
                    headers={"authorization": request.headers.get("authorization", "")},
                    timeout=3.0,
                )
                if prof.status_code == 200:
                    data = prof.json()
                    for ev in (data.get("recent_support_feed") or []):
                        if ev.get("user_id"):
                            target_user_ids.add(str(ev["user_id"]))
        except Exception:
            pass
        target_label = f"Arena: {match.get('company_name')}"

    recipients = [by_id[uid] for uid in target_user_ids if uid in by_id]
    if not recipients:
        raise HTTPException(status_code=400, detail="Resolved audience has 0 matching recipients.")

    in_app_saved = 0
    fcm_sent = 0
    fcm_no_token = 0
    email_queued = 0
    email_smtp_fallback = 0
    failed_count = 0

    # 1. Batch FCM Push (+ in-app Notification row) if selected
    if "fcm" in channels:
        async def _send_push_for_user(u: User) -> str:
            has_tok = bool(getattr(u, "fcm_token", None))
            ok = await send_fcm_notification(
                user_id=str(u.id),
                title=body.title.strip(),
                body=body.message.strip(),
                notification_type=body.event_type,
                data={"link": body.link, "event_type": body.event_type} if body.link else {"event_type": body.event_type},
            )
            if ok:
                return "sent"
            return "no_token" if not has_tok else "failed"

        push_results = await asyncio.gather(*(_send_push_for_user(u) for u in recipients), return_exceptions=True)
        for res in push_results:
            in_app_saved += 1
            if res == "sent":
                fcm_sent += 1
            elif res == "no_token":
                fcm_no_token += 1
            else:
                failed_count += 1

    # 2. Batch Email fan-out through RabbitMQ -> notification-service (SMTP fallback if RabbitMQ offline)
    if "email" in channels:
        inner_html = _build_broadcast_email_html(body.title.strip(), body.message.strip(), body.event_type, body.link)
        email_events = [
            {
                "event_type": "email",
                "user_id": str(u.id),
                "recipient": u.email,
                "template_id": "raw_email",
                "payload": {
                    "subject": body.title.strip(),
                    "body": inner_html,
                    "event_type": body.event_type,
                },
            }
            for u in recipients
            if u.email
        ]
        if email_events:
            queued = await asyncio.to_thread(publish_batch_events, email_events)
            email_queued = queued
            if queued < len(email_events):
                # Direct SMTP fallback for any messages not accepted by RabbitMQ
                full_html = BASE_TEMPLATE.format(
                    subject=html.escape(body.title.strip()),
                    content=inner_html,
                    year=datetime.utcnow().year,
                )
                for ev in email_events[queued:]:
                    ok = await asyncio.to_thread(send_direct_smtp, ev["recipient"], body.title.strip(), full_html)
                    if ok:
                        email_smtp_fallback += 1
                    else:
                        failed_count += 1

    log = AdminBroadcastLog(
        title=body.title.strip(),
        message=body.message.strip(),
        event_type=body.event_type,
        target_mode=body.target_mode,
        target_label=target_label,
        target_ref_id=body.event_ref_id,
        channels=channels,
        link=body.link,
        audience_count=len(recipients),
        in_app_saved=in_app_saved,
        fcm_sent=fcm_sent,
        fcm_no_token=fcm_no_token,
        email_queued=email_queued,
        email_smtp_fallback=email_smtp_fallback,
        failed_count=failed_count,
        dispatched_by_id=str(admin.id),
        dispatched_by_name=admin.name,
    )
    await log.insert()

    return {
        "status": "dispatched",
        "log_id": str(log.id),
        "target_label": target_label,
        "audience_count": len(recipients),
        "channels": channels,
        "in_app_saved": in_app_saved,
        "fcm_sent": fcm_sent,
        "fcm_no_token": fcm_no_token,
        "email_queued": email_queued,
        "email_smtp_fallback": email_smtp_fallback,
        "failed_count": failed_count,
    }
