import asyncio
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import sys
from types import SimpleNamespace
import uuid

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

# Ensure backend-python root is importable
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("SECRET_KEY", "test-secret-key-for-vendor-marketplace")
os.environ.setdefault("VAULT_ENCRYPTION_KEY", "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=")

# IMPORTANT: import app.database BEFORE app.auth to avoid user <-> community circular import
from app.database import Base, get_sql_db  # noqa: E402
from app.auth import get_current_user  # noqa: E402
from app.models.subscription import Subscription  # noqa: E402
from app.models.vendor_marketplace import (  # noqa: E402
    QuoteRequest,
    QuoteRequestTarget,
    VendorProfile,
    VendorQuote,
    VendorReview,
    VendorShortlistItem,
)
from app.api.v1 import vendors as vendors_module  # noqa: E402
from app.services import vendor_marketplace_service as vm_service  # noqa: E402


def _make_sqlite_db():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(
        bind=engine,
        tables=[
            VendorProfile.__table__,
            VendorShortlistItem.__table__,
            QuoteRequest.__table__,
            QuoteRequestTarget.__table__,
            VendorQuote.__table__,
            VendorReview.__table__,
            Subscription.__table__,
        ],
    )
    return engine, sessionmaker(autocommit=False, autoflush=False, expire_on_commit=False, bind=engine)


def _fake_user(
    user_id: str,
    role: str = "founder",
    email: str = "buyer@example.com",
    name: str = "Buyer One",
    is_pro: bool = False,
):
    return SimpleNamespace(
        id=user_id,
        role=role,
        email=email,
        name=name,
        company="TestCorp",
        phone_number="+91 90000 00001",
        is_pro=is_pro,
        is_active=True,
        created_at=datetime.now(timezone.utc),
    )


def _setup_test_app(monkeypatch):
    engine, SessionLocal = _make_sqlite_db()
    test_app = FastAPI()
    test_app.include_router(vendors_module.router, prefix="/api/v1")

    state = {"user": _fake_user("buyer-free", role="founder", is_pro=False)}
    notifications = []
    emails = []
    vault_store = {}

    def _override_db():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    def _override_user():
        return state["user"]

    test_app.dependency_overrides[get_sql_db] = _override_db
    test_app.dependency_overrides[get_current_user] = _override_user

    async def _fake_send_notification(**kwargs):
        notifications.append(kwargs)

    async def _fake_notify_admins(**kwargs):
        notifications.append({"admin": True, **kwargs})

    async def _fake_send_direct_smtp(**kwargs):
        emails.append(kwargs)
        return True

    def _fake_save_encrypted(user_id: str, filename: str, data: bytes):
        rel = f"enc/{user_id}/{uuid.uuid4()}_{filename}"
        vault_store[rel] = data
        return rel, "sha256-test", len(data)

    def _fake_read_decrypted(user_id: str, relative_path: str, expected_hash=None):
        return vault_store[relative_path]

    async def _fake_log_vault(**kwargs):
        return None

    class _FakeVaultDoc:
        _docs = {}

        def __init__(self, **kwargs):
            self.id = kwargs.get("id") or str(uuid.uuid4())
            for k, v in kwargs.items():
                setattr(self, k, v)

        async def insert(self):
            _FakeVaultDoc._docs[str(self.id)] = self
            return self

        @classmethod
        async def get(cls, doc_id: str):
            return cls._docs.get(str(doc_id))

    async def _fake_call_gateway_json(**kwargs):
        return None

    monkeypatch.setattr(vendors_module, "send_notification", _fake_send_notification)
    monkeypatch.setattr(vendors_module, "notify_admins", _fake_notify_admins)
    monkeypatch.setattr(vendors_module, "send_direct_smtp", _fake_send_direct_smtp)
    monkeypatch.setattr(vm_service, "send_notification", _fake_send_notification)
    monkeypatch.setattr(vm_service, "_call_gateway_json", _fake_call_gateway_json)
    monkeypatch.setattr(vendors_module, "VaultDocument", _FakeVaultDoc)
    monkeypatch.setattr(vendors_module.vault_service, "save_encrypted_file", _fake_save_encrypted)
    monkeypatch.setattr(vendors_module.vault_service, "read_decrypted_file", _fake_read_decrypted)
    monkeypatch.setattr(vendors_module.vault_service, "log_vault_action", _fake_log_vault)

    client = TestClient(test_app)
    return client, SessionLocal, state, notifications, emails


def _seed_vendor(
    db,
    *,
    owner_user_id: str,
    business_name: str,
    status: str = "verified",
    categories=None,
    city: str = "Bengaluru",
    serves_remote: bool = True,
    min_price: float = 15000.0,
    max_price: float = 50000.0,
    min_delivery_days: int = 7,
    avg_rating: float = 4.5,
    review_count: int = 2,
    contact_email: str = "vendor@agency.com",
    contact_phone: str = "+91 98888 12345",
):
    vendor = VendorProfile(
        id=str(uuid.uuid4()),
        owner_user_id=owner_user_id,
        business_name=business_name,
        description=f"{business_name} full-stack advisory and execution",
        city=city,
        state="Karnataka",
        serves_remote=serves_remote,
        team_size="10-25",
        years_in_business=5,
        categories=categories or ["CA & Accounting"],
        services=[
            {
                "id": str(uuid.uuid4()),
                "title": "Startup Retainer",
                "description": "Monthly filings and compliance",
                "price_min": min_price,
                "price_max": max_price,
                "currency": "INR",
                "delivery_days_min": min_delivery_days,
                "delivery_days_max": min_delivery_days + 5,
                "unit": "project",
            }
        ],
        portfolio=[],
        kyb_docs={"gst_certificate": {"vault_doc_id": "secret-kyb-doc", "original_filename": "gst.pdf"}},
        min_price=min_price,
        max_price=max_price,
        min_delivery_days=min_delivery_days,
        avg_rating=avg_rating,
        review_count=review_count,
        contact_email=contact_email,
        contact_phone=contact_phone,
        status=status,
        verified_badge=(status == "verified"),
    )
    db.add(vendor)
    db.commit()
    db.refresh(vendor)
    return vendor


# ─── Step 2 Tests: Search, Filters, Sorting, Pagination & Contact Redaction ───

def test_marketplace_search_filters_sorting_and_redaction(monkeypatch):
    client, SessionLocal, state, _, _ = _setup_test_app(monkeypatch)
    db = SessionLocal()
    try:
        v1 = _seed_vendor(
            db,
            owner_user_id="v1-owner",
            business_name="Alpha Tax Partners",
            categories=["CA & Accounting"],
            city="Bengaluru",
            serves_remote=True,
            min_price=25000,
            max_price=60000,
            min_delivery_days=5,
            avg_rating=4.9,
            contact_email="secret-alpha@tax.in",
            contact_phone="+91 91111 00001",
        )
        v2 = _seed_vendor(
            db,
            owner_user_id="v2-owner",
            business_name="Budget Legal LLP",
            categories=["Legal & Compliance"],
            city="Mumbai",
            serves_remote=False,
            min_price=10000,
            max_price=20000,
            min_delivery_days=14,
            avg_rating=4.1,
            contact_email="secret-budget@legal.in",
            contact_phone="+91 91111 00002",
        )
        v3 = _seed_vendor(
            db,
            owner_user_id="v3-owner",
            business_name="Flash Cloud Studio",
            categories=["Cloud & DevOps"],
            city="Bengaluru",
            serves_remote=True,
            min_price=40000,
            max_price=90000,
            min_delivery_days=2,
            avg_rating=4.7,
        )
        v_unverified = _seed_vendor(
            db,
            owner_user_id="v4-owner",
            business_name="Unverified Draft Co",
            status="under_review",
        )
        v_suspended = _seed_vendor(
            db,
            owner_user_id="v5-owner",
            business_name="Suspended Co",
            status="suspended",
        )
    finally:
        db.close()

    state["user"] = _fake_user("buyer-1", role="founder", is_pro=False)

    # Default search: only verified vendors returned, sorted by rating desc
    res = client.get("/api/v1/vendors")
    assert res.status_code == 200
    data = res.json()
    names = [v["business_name"] for v in data["vendors"]]
    assert names == ["Alpha Tax Partners", "Flash Cloud Studio", "Budget Legal LLP"]
    assert "Unverified Draft Co" not in names
    assert "Suspended Co" not in names

    # Verify KYB docs & contact info never exposed in search
    for v in data["vendors"]:
        assert "kyb_docs" not in v
        assert v["contact_email"] is None
        assert v["contact_phone"] is None
        assert v["contact_revealed"] is False

    # Filter by category + remote_only
    res_cat = client.get("/api/v1/vendors", params={"category": "Legal & Compliance", "remote_only": False})
    assert res_cat.status_code == 200
    assert [v["business_name"] for v in res_cat.json()["vendors"]] == ["Budget Legal LLP"]

    res_remote = client.get("/api/v1/vendors", params={"remote_only": True, "city": "Mumbai"})
    assert res_remote.status_code == 200
    assert res_remote.json()["vendors"] == []

    # Sort by price asc & delivery asc
    res_price = client.get("/api/v1/vendors", params={"sort": "price"})
    assert [v["business_name"] for v in res_price.json()["vendors"]] == [
        "Budget Legal LLP",
        "Alpha Tax Partners",
        "Flash Cloud Studio",
    ]
    res_delivery = client.get("/api/v1/vendors", params={"sort": "delivery", "max_delivery_days": 5})
    assert [v["business_name"] for v in res_delivery.json()["vendors"]] == [
        "Flash Cloud Studio",
        "Alpha Tax Partners",
    ]

    # Pagination
    res_p2 = client.get("/api/v1/vendors", params={"page": 2, "page_size": 2, "sort": "rating"})
    assert res_p2.status_code == 200
    assert res_p2.json()["total"] == 3
    assert res_p2.json()["total_pages"] == 2
    assert len(res_p2.json()["vendors"]) == 1

    # Public profile hides unverified vendor and hides verified vendor contact info
    assert client.get(f"/api/v1/vendors/{v_unverified.id}").status_code == 404
    prof = client.get(f"/api/v1/vendors/{v1.id}")
    assert prof.status_code == 200
    assert prof.json()["vendor"]["contact_email"] is None
    assert prof.json()["vendor"]["contact_phone"] is None
    assert prof.json()["vendor"]["verified_badge"] is True


# ─── Step 3, 4 & 5 Full Workflow, Access Rules, Pro Gating & Lifecycle Sweep ──

def test_shortlist_rfq_quotes_compare_accept_review_and_pro_gating(monkeypatch):
    client, SessionLocal, state, notifications, emails = _setup_test_app(monkeypatch)
    db = SessionLocal()
    try:
        verified_vendors = [
            _seed_vendor(
                db,
                owner_user_id=f"vendor-owner-{i}",
                business_name=f"Verified Vendor {i}",
                contact_email=f"contact{i}@vendor.io",
                contact_phone=f"+91 99999 0000{i}",
            )
            for i in range(6)
        ]
        pending_vendor = _seed_vendor(
            db,
            owner_user_id="vendor-pending",
            business_name="Pending Vendor",
            status="pending",
        )
    finally:
        db.close()

    # Non-founder buyer role (e.g. established company / investor) must be allowed
    buyer_free = _fake_user("buyer-free-1", role="investor", email="inv@fund.com", name="Seed Fund", is_pro=False)
    buyer_other = _fake_user("buyer-other-2", role="founder", email="other@co.com", name="Other Buyer", is_pro=False)
    buyer_pro = _fake_user("buyer-pro-3", role="founder", email="pro@co.com", name="Pro Founder", is_pro=True)

    # 1) Shortlist max-5 & verified-only checks
    state["user"] = buyer_free
    assert client.post(f"/api/v1/vendors/shortlist/{pending_vendor.id}").status_code == 404
    for v in verified_vendors[:5]:
        r = client.post(f"/api/v1/vendors/shortlist/{v.id}")
        assert r.status_code == 200
    r_sixth = client.post(f"/api/v1/vendors/shortlist/{verified_vendors[5].id}")
    assert r_sixth.status_code == 400
    assert "up to 5" in r_sixth.json()["detail"].lower()

    # Remove 3 so we can send targeted RFQ to 2 verified + 1 external vendor
    for v in verified_vendors[2:5]:
        assert client.delete(f"/api/v1/vendors/shortlist/{v.id}").status_code == 200

    # 2) Pro-plan monetization check on AI Scope Assist
    r_ai_free = client.post(
        "/api/v1/vendors/requests/ai-scope",
        json={"title": "GST & Statutory Audit", "requirement_description": "Need FY26 audit and monthly GST filings for SaaS startup."},
    )
    assert r_ai_free.status_code == 403

    # Pro user (via is_pro=True) unlocks AI Scope Assist
    state["user"] = buyer_pro
    r_ai_pro = client.post(
        "/api/v1/vendors/requests/ai-scope",
        json={"title": "GST & Statutory Audit", "requirement_description": "Need FY26 audit and monthly GST filings for SaaS startup."},
    )
    assert r_ai_pro.status_code == 200
    assert len(r_ai_pro.json()["scope"]["deliverables"]) >= 1

    # Pro entitlement via Subscription table also works for a user with is_pro=False
    sub_user = _fake_user("buyer-sub-pro", role="founder", email="subpro@co.com", name="Sub Pro", is_pro=False)
    db = SessionLocal()
    try:
        db.add(Subscription(id=str(uuid.uuid4()), user_id=sub_user.id, plan="pro", status="active"))
        db.commit()
    finally:
        db.close()
    state["user"] = sub_user
    assert client.post(
        "/api/v1/vendors/requests/ai-scope",
        json={"title": "Cloud Infra", "requirement_description": "Migrate Kubernetes cluster and SOC2 hardening across staging and prod."},
    ).status_code == 200

    # 3) Free buyer creates normal multi-vendor RFQ + external email (no AI needed)
    state["user"] = buyer_free
    r_rfq = client.post(
        "/api/v1/vendors/requests",
        json={
            "title": "Annual Statutory Audit & Tax Filing",
            "requirement_description": "Looking for full-year statutory audit, ROC filings, and quarterly TDS compliance.",
            "budget_min": 30000,
            "budget_max": 75000,
            "currency": "INR",
            "location": "Bengaluru",
            "remote_ok": True,
            "use_shortlist": True,
            "external_emails": ["outside.ca@firm.in"],
        },
    )
    assert r_rfq.status_code == 201
    rfq = r_rfq.json()["request"]
    req_id = rfq["id"]
    assert len(rfq["targets"]) == 3
    assert len(emails) == 1  # External email invite dispatched

    v0_target = next(t for t in rfq["targets"] if t["vendor_id"] == verified_vendors[0].id)
    v1_target = next(t for t in rfq["targets"] if t["vendor_id"] == verified_vendors[1].id)
    ext_target = next(t for t in rfq["targets"] if t["is_external"])

    # Cannot target unverified vendor
    assert client.post(
        "/api/v1/vendors/requests",
        json={
            "title": "Unverified Attempt",
            "requirement_description": "Trying to send quote request to an unverified vendor.",
            "vendor_ids": [pending_vendor.id],
        },
    ).status_code == 400

    # 4) Vendor isolation & status transitions: sent -> viewed -> quoted / declined
    vendor0_user = _fake_user("vendor-owner-0", role="founder", email="v0@v.io", name="V0")
    vendor1_user = _fake_user("vendor-owner-1", role="founder", email="v1@v.io", name="V1")
    vendor2_user = _fake_user("vendor-owner-2", role="founder", email="v2@v.io", name="V2")

    # Vendor 2 was NOT invited -> empty inbox & 404 on vendor 0's target
    state["user"] = vendor2_user
    assert client.get("/api/v1/vendors/me/requests").json()["requests"] == []
    assert client.get(f"/api/v1/vendors/me/requests/{v0_target['id']}").status_code == 404

    # Vendor 0 opens request -> status becomes 'viewed'
    state["user"] = vendor0_user
    r_v0_open = client.get(f"/api/v1/vendors/me/requests/{v0_target['id']}")
    assert r_v0_open.status_code == 200
    assert r_v0_open.json()["request"]["target_status"] == "viewed"

    # Vendor 0 uploads invalid PDF -> 400
    r_bad_pdf = client.post(
        f"/api/v1/vendors/me/requests/{v0_target['id']}/quote",
        data={
            "line_items": json.dumps([{"title": "Audit", "amount": 40000}]),
            "total_price": "40000",
            "delivery_days": "12",
            "payment_terms": "50% upfront, 50% on delivery",
        },
        files={"pdf_file": ("bad.exe", b"MZ\x90\x00not-a-pdf", "application/pdf")},
    )
    assert r_bad_pdf.status_code == 400

    # Vendor 0 submits valid quote + PDF
    r_q0 = client.post(
        f"/api/v1/vendors/me/requests/{v0_target['id']}/quote",
        data={
            "line_items": json.dumps([{"title": "Statutory Audit", "amount": 42000}]),
            "total_price": "42000",
            "currency": "INR",
            "tax_included": "false",
            "inclusions": json.dumps(["Audit report", "ROC filing"]),
            "exclusions": json.dumps(["Government challans"]),
            "delivery_days": "10",
            "payment_terms": "100% upfront advance",
            "valid_until": "2027-01-31",
            "notes": "Includes partner signoff",
        },
        files={"pdf_file": ("proposal.pdf", b"%PDF-1.4\n%test-quote-pdf\n", "application/pdf")},
    )
    assert r_q0.status_code == 200
    q0 = r_q0.json()["quote"]
    assert q0["status"] == "submitted"
    assert q0["has_pdf"] is True

    # Vendor 1 declines request
    state["user"] = vendor1_user
    r_dec = client.post(
        f"/api/v1/vendors/me/requests/{v1_target['id']}/decline",
        json={"reason": "Fully booked this quarter"},
    )
    assert r_dec.status_code == 200
    assert r_dec.json()["request"]["target_status"] == "declined"

    # External vendor submits 1-click quote without login
    ext_token = ext_target["external_quote_path"].split("/")[-1]
    r_ext_get = client.get(f"/api/v1/vendors/external-quote/{ext_token}")
    assert r_ext_get.status_code == 200
    assert r_ext_get.json()["invitation"]["status"] == "viewed"

    r_ext_post = client.post(
        f"/api/v1/vendors/external-quote/{ext_token}",
        data={
            "vendor_name": "Outside Tax LLP",
            "external_phone": "+91 97777 66666",
            "line_items": json.dumps([{"title": "Complete Audit", "amount": 35000}]),
            "total_price": "35000",
            "tax_included": "true",
            "inclusions": json.dumps(["Audit", "ROC", "GST reconciliation"]),
            "exclusions": json.dumps([]),
            "delivery_days": "7",
            "payment_terms": "50% upfront, 50% milestone",
            "valid_until": "2027-02-15",
        },
    )
    assert r_ext_post.status_code == 200
    q_ext = r_ext_post.json()["quote"]

    # PDF access isolation: unrelated user gets 403, buyer gets 200
    state["user"] = buyer_other
    assert client.get(f"/api/v1/vendors/quotes/{q0['id']}/pdf").status_code == 403
    assert client.get(f"/api/v1/vendors/requests/{req_id}/compare").status_code == 404
    assert client.post(f"/api/v1/vendors/quotes/{q0['id']}/accept").status_code == 403

    state["user"] = buyer_free
    r_pdf_ok = client.get(f"/api/v1/vendors/quotes/{q0['id']}/pdf")
    assert r_pdf_ok.status_code == 200
    assert r_pdf_ok.content.startswith(b"%PDF-1.4")

    # 5) Comparison table highlights lowest price & fastest delivery + Pro-gated AI Summary
    r_cmp = client.get(f"/api/v1/vendors/requests/{req_id}/compare")
    assert r_cmp.status_code == 200
    cmp_data = r_cmp.json()
    assert cmp_data["lowest_price"] == 35000.0
    assert cmp_data["fastest_delivery_days"] == 7
    assert cmp_data["is_pro"] is False
    cmp_q0 = next(q for q in cmp_data["request"]["quotes"] if q["id"] == q0["id"])
    cmp_qext = next(q for q in cmp_data["request"]["quotes"] if q["id"] == q_ext["id"])
    assert cmp_qext["is_lowest_price"] is True
    assert cmp_qext["is_fastest_delivery"] is True
    assert cmp_q0["is_lowest_price"] is False
    # Contact details remain hidden before accept
    assert cmp_q0["contact_email"] is None
    assert cmp_qext["contact_email"] is None

    # Free user blocked from AI comparison summary (403); Pro-enabled buyer gets AI summary (200)
    assert client.post(f"/api/v1/vendors/requests/{req_id}/ai-summary").status_code == 403
    buyer_free.is_pro = True
    r_ai_sum = client.post(f"/api/v1/vendors/requests/{req_id}/ai-summary")
    assert r_ai_sum.status_code == 200
    summary = r_ai_sum.json()["ai_summary"]
    assert "AI Guidance" in summary["label"]
    assert any("100%" in f["issue"] or "upfront" in f["issue"].lower() for f in summary["payment_risk_flags"])

    # Shortlist & Accept quote q0 -> rejects competing quotes, reveals contact, notifies both
    assert client.post(f"/api/v1/vendors/quotes/{q0['id']}/shortlist").json()["quote"]["status"] == "shortlisted"
    r_acc = client.post(f"/api/v1/vendors/quotes/{q0['id']}/accept")
    assert r_acc.status_code == 200
    acc_data = r_acc.json()
    assert acc_data["request_status"] == "awarded"
    assert acc_data["quote"]["status"] == "accepted"
    assert acc_data["quote"]["contact_email"] == "contact0@vendor.io"
    assert acc_data["quote"]["contact_phone"] == "+91 99999 00000"

    # Public profile now reveals contact for the buyer who accepted, still hidden for other buyer
    assert client.get(f"/api/v1/vendors/{verified_vendors[0].id}").json()["vendor"]["contact_email"] == "contact0@vendor.io"
    state["user"] = buyer_other
    assert client.get(f"/api/v1/vendors/{verified_vendors[0].id}").json()["vendor"]["contact_email"] is None

    # Competing quote q_ext was automatically rejected
    state["user"] = buyer_free
    cmp_after = client.get(f"/api/v1/vendors/requests/{req_id}/compare").json()["request"]["quotes"]
    assert next(q for q in cmp_after if q["id"] == q_ext["id"])["status"] == "rejected"

    # 6) Review rules: cannot review rejected quote, valid review updates rating & vendor dashboard, cannot review twice
    assert client.post(
        f"/api/v1/vendors/quotes/{q_ext['id']}/review",
        json={"rating": 4, "review_text": "Fast quote"},
    ).status_code == 400

    r_rev = client.post(
        f"/api/v1/vendors/quotes/{q0['id']}/review",
        json={"rating": 5, "review_text": "Transparent pricing and smooth delivery."},
    )
    assert r_rev.status_code == 201
    # Initial seeded reviews: 2 reviews at 4.5, plus 1 new review in VendorReview table -> recalculated from VendorReview rows
    assert r_rev.json()["vendor_review_count"] == 1
    assert r_rev.json()["vendor_avg_rating"] == 5.0

    # Duplicate review rejected
    assert client.post(
        f"/api/v1/vendors/quotes/{q0['id']}/review",
        json={"rating": 3, "review_text": "Duplicate"},
    ).status_code == 400

    state["user"] = vendor0_user
    v_reviews = client.get("/api/v1/vendors/me/reviews").json()
    assert v_reviews["review_count"] == 1
    assert v_reviews["reviews"][0]["rating"] == 5


def test_buyer_rate_limit_and_lifecycle_expiry_reminders(monkeypatch):
    client, SessionLocal, state, notifications, _ = _setup_test_app(monkeypatch)
    db = SessionLocal()
    try:
        v1 = _seed_vendor(db, owner_user_id="rl-vendor-1", business_name="RL Vendor 1")
        v2 = _seed_vendor(db, owner_user_id="rl-vendor-2", business_name="RL Vendor 2")
    finally:
        db.close()

    state["user"] = _fake_user("rl-buyer", role="founder", is_pro=False)

    # Create 5 RFQs within an hour -> all succeed; 6th returns 429
    created_ids = []
    for idx in range(5):
        r = client.post(
            "/api/v1/vendors/requests",
            json={
                "title": f"RFQ Batch #{idx + 1}",
                "requirement_description": "Need vendor proposal for compliance and audit work.",
                "vendor_ids": [v1.id, v2.id],
            },
        )
        assert r.status_code == 201
        created_ids.append(r.json()["request"]["id"])

    r_limit = client.post(
        "/api/v1/vendors/requests",
        json={
            "title": "RFQ Batch #6 Over Limit",
            "requirement_description": "This sixth request in one hour must be rate limited.",
            "vendor_ids": [v1.id],
        },
    )
    assert r_limit.status_code == 429

    # Test lifecycle sweep: mark v2 as declined on first request, keep v1 sent
    db = SessionLocal()
    try:
        req = db.query(QuoteRequest).filter(QuoteRequest.id == created_ids[0]).first()
        t1 = db.query(QuoteRequestTarget).filter(
            QuoteRequestTarget.request_id == req.id,
            QuoteRequestTarget.vendor_id == v1.id,
        ).first()
        t2 = db.query(QuoteRequestTarget).filter(
            QuoteRequestTarget.request_id == req.id,
            QuoteRequestTarget.vendor_id == v2.id,
        ).first()
        t2.status = "declined"
        db.commit()

        # 36 hours before expiry -> 48h reminder fires once for t1, not for declined t2
        within_48h = req.expires_at - timedelta(hours=36)
        res1 = asyncio.run(vm_service.run_vendor_quote_lifecycle_sweep(db, now=within_48h))
        assert res1["reminders_sent"] >= 1
        assert res1["expired_targets"] == 0

        # Idempotent second pass at same timestamp does not re-send reminder for t1
        before_count = len(notifications)
        res2 = asyncio.run(vm_service.run_vendor_quote_lifecycle_sweep(db, now=within_48h))
        assert res2["reminders_sent"] == 0
        assert len(notifications) == before_count

        # After 7-day expiry -> open request and unquoted target become expired; declined target stays declined
        after_expiry = req.expires_at + timedelta(minutes=5)
        res3 = asyncio.run(vm_service.run_vendor_quote_lifecycle_sweep(db, now=after_expiry))
        assert res3["expired_targets"] >= 1
        assert res3["expired_requests"] >= 1

        db.refresh(req)
        db.refresh(t1)
        db.refresh(t2)
        assert req.status == "expired"
        assert t1.status == "expired"
        assert t2.status == "declined"
    finally:
        db.close()
