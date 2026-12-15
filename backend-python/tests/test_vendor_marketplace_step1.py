import io
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.database import Base, get_sql_db
from app.auth import get_current_user
from app.models.vendor_marketplace import VendorProfile
from app.api.v1 import vendors as vendors_api


def _await(coro):
    try:
        coro.send(None)
    except StopIteration as stop:
        return stop.value
    raise RuntimeError("Coroutine yielded pending future in synchronous test harness")


def _make_sqlite_db():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine, tables=[VendorProfile.__table__])
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    return engine, SessionLocal


def _fake_user(user_id="vendor-user-1", role="founder"):
    return SimpleNamespace(
        id=user_id,
        name="Rohan Kapoor",
        email="rohan@lexcounsel.in",
        role=role,
        company="LexCounsel LLP",
        phone_number="+91-9811122233",
    )


def _fake_upload(filename="doc.pdf", content_type="application/pdf", payload=b"%PDF-1.4\n%fake-pdf\n"):
    upload = MagicMock()
    upload.filename = filename
    upload.content_type = content_type
    upload.read = AsyncMock(return_value=payload)
    return upload


def test_step1_multistep_draft_kyb_submit_reject_resubmit_approve_suspend():
    _engine, SessionLocal = _make_sqlite_db()
    db = SessionLocal()
    vendor_user = _fake_user("vendor-u1", role="founder")
    admin_user = _fake_user("admin-u1", role="admin")

    # Step 1: Business basics draft save
    r1 = vendors_api.save_vendor_draft(
        vendors_api.VendorDraftRequest(
            business_name="LexCounsel LLP",
            description="Startup incorporation, SAFE notes, and IP counsel.",
            city="Bengaluru",
            state="Karnataka",
            serves_remote=True,
            team_size="11-50",
            years_in_business=6,
            website="https://lexcounsel.example",
            contact_email="desk@lexcounsel.in",
            contact_phone="+91-9811122233",
            current_step=1,
        ),
        user=vendor_user,
        db=db,
    )
    assert r1["vendor"]["status"] == "pending"
    assert r1["vendor"]["current_step"] == 1

    # Invalid price range blocked
    with pytest.raises(HTTPException) as bad_svc:
        vendors_api.save_vendor_draft(
            vendors_api.VendorDraftRequest(
                services=[
                    vendors_api.VendorServiceInput(
                        title="Bad Service",
                        price_min=50000,
                        price_max=10000,
                    )
                ]
            ),
            user=vendor_user,
            db=db,
        )
    assert bad_svc.value.status_code == 400

    # Step 2: Categories & services
    r2 = vendors_api.save_vendor_draft(
        vendors_api.VendorDraftRequest(
            categories=["Legal & Compliance"],
            services=[
                vendors_api.VendorServiceInput(
                    title="Private Limited Incorporation",
                    description="MCA filing, MOA/AOA, PAN/TAN",
                    price_min=15000,
                    price_max=25000,
                    delivery_days_min=5,
                    delivery_days_max=10,
                )
            ],
            current_step=2,
        ),
        user=vendor_user,
        db=db,
    )
    assert r2["vendor"]["min_price"] == 15000.0
    assert r2["vendor"]["min_delivery_days"] == 5

    # Incomplete submission before KYB docs fails
    with pytest.raises(HTTPException) as inc_exc:
        _await(vendors_api.submit_vendor_for_review(user=vendor_user, db=db))
    assert inc_exc.value.status_code == 400
    assert "gst_certificate" in inc_exc.value.detail

    # Step 3: KYB upload validation (bad magic bytes rejected)
    with pytest.raises(HTTPException) as bad_magic:
        _await(
            vendors_api.upload_vendor_kyb_document(
                doc_type="gst_certificate",
                file=_fake_upload("evil.pdf", "application/pdf", b"NOT_A_PDF"),
                user=vendor_user,
                db=db,
            )
        )
    assert bad_magic.value.status_code == 400

    # Oversized file rejected
    with pytest.raises(HTTPException) as too_big:
        _await(
            vendors_api.upload_vendor_kyb_document(
                doc_type="gst_certificate",
                file=_fake_upload("big.pdf", "application/pdf", b"%PDF-" + b"0" * (10 * 1024 * 1024 + 10)),
                user=vendor_user,
                db=db,
            )
        )
    assert too_big.value.status_code == 413

    # Upload all 4 KYB docs cleanly with mocked VaultDocument persistence
    inserted_docs = {}

    class FakeVaultDoc:
        def __init__(self, **kwargs):
            self.id = f"vdoc-{len(inserted_docs) + 1}"
            for k, v in kwargs.items():
                setattr(self, k, v)

        async def insert(self):
            inserted_docs[self.id] = self

        @classmethod
        async def get(cls, doc_id):
            return inserted_docs.get(doc_id)

    with (
        patch.object(vendors_api, "VaultDocument", FakeVaultDoc),
        patch.object(vendors_api.vault_service, "save_encrypted_file", return_value=("vendor-u1/enc.pdf.enc", "h" * 64, 18)),
        patch.object(vendors_api.vault_service, "log_vault_action", AsyncMock()),
    ):
        for slot in ("gst_certificate", "company_pan", "cert_incorporation", "bank_proof"):
            res = _await(
                vendors_api.upload_vendor_kyb_document(
                    doc_type=slot,
                    file=_fake_upload(f"{slot}.pdf", "application/pdf", b"%PDF-1.4 valid"),
                    user=vendor_user,
                    db=db,
                )
            )
        assert len(res["vendor"]["kyb_docs"]) == 4

    # Step 4: Portfolio
    r4 = vendors_api.save_vendor_draft(
        vendors_api.VendorDraftRequest(
            portfolio=[
                vendors_api.VendorPortfolioInput(
                    title="Seed Round Compliance",
                    description="Closed 12 angel SAFE rounds",
                    client_name="Acme Robotics",
                    external_url="https://lexcounsel.example/case-1",
                )
            ],
            current_step=4,
        ),
        user=vendor_user,
        db=db,
    )
    assert len(r4["vendor"]["portfolio"]) == 1

    # Step 5: Submit for review -> under_review & notifies admins
    notify_admins_mock = AsyncMock()
    send_notif_mock = AsyncMock()
    with patch.object(vendors_api, "notify_admins", notify_admins_mock):
        submitted = _await(vendors_api.submit_vendor_for_review(user=vendor_user, db=db))
    assert submitted["vendor"]["status"] == "under_review"
    assert submitted["vendor"]["verified_badge"] is False
    notify_admins_mock.assert_awaited_once()

    # Admin reject requires reason
    with pytest.raises(HTTPException) as rej_no_reason:
        _await(
            vendors_api.admin_review_vendor(
                vendor_id=submitted["vendor"]["id"],
                body=vendors_api.VendorAdminReviewRequest(action="reject", reason="  "),
                admin=admin_user,
                db=db,
            )
        )
    assert rej_no_reason.value.status_code == 400

    # Admin reject with reason -> rejected, notifies vendor
    with patch.object(vendors_api, "send_notification", send_notif_mock):
        rejected = _await(
            vendors_api.admin_review_vendor(
                vendor_id=submitted["vendor"]["id"],
                body=vendors_api.VendorAdminReviewRequest(action="reject", reason="Bank proof is blurry."),
                admin=admin_user,
                db=db,
            )
        )
    assert rejected["vendor"]["status"] == "rejected"
    assert rejected["vendor"]["rejection_reason"] == "Bank proof is blurry."
    assert rejected["vendor"]["verified_badge"] is False
    send_notif_mock.assert_awaited_once()

    # Vendor fixes and resubmits -> under_review
    with patch.object(vendors_api, "notify_admins", AsyncMock()):
        resubmitted = _await(vendors_api.submit_vendor_for_review(user=vendor_user, db=db))
    assert resubmitted["vendor"]["status"] == "under_review"
    assert resubmitted["vendor"]["rejection_reason"] is None

    # Admin approves -> verified + Verified on FounderHQ badge
    with patch.object(vendors_api, "send_notification", AsyncMock()):
        approved = _await(
            vendors_api.admin_review_vendor(
                vendor_id=resubmitted["vendor"]["id"],
                body=vendors_api.VendorAdminReviewRequest(action="approve"),
                admin=admin_user,
                db=db,
            )
        )
    assert approved["vendor"]["status"] == "verified"
    assert approved["vendor"]["verified_badge"] is True

    # Admin suspends -> suspended + badge removed + edits blocked
    with patch.object(vendors_api, "send_notification", AsyncMock()):
        suspended = _await(
            vendors_api.admin_review_vendor(
                vendor_id=approved["vendor"]["id"],
                body=vendors_api.VendorAdminReviewRequest(action="suspend", reason="SLA breach"),
                admin=admin_user,
                db=db,
            )
        )
    assert suspended["vendor"]["status"] == "suspended"
    assert suspended["vendor"]["verified_badge"] is False

    with pytest.raises(HTTPException) as edit_blocked:
        vendors_api.save_vendor_draft(
            vendors_api.VendorDraftRequest(business_name="Renamed"),
            user=vendor_user,
            db=db,
        )
    assert edit_blocked.value.status_code == 403

    # Admin reinstates -> verified
    with patch.object(vendors_api, "send_notification", AsyncMock()):
        reinstated = _await(
            vendors_api.admin_review_vendor(
                vendor_id=approved["vendor"]["id"],
                body=vendors_api.VendorAdminReviewRequest(action="reinstate"),
                admin=admin_user,
                db=db,
            )
        )
    assert reinstated["vendor"]["status"] == "verified"
    assert reinstated["vendor"]["verified_badge"] is True


def test_step1_access_control_admin_and_kyb_isolation():
    engine, SessionLocal = _make_sqlite_db()
    app = FastAPI()
    app.include_router(vendors_api.router, prefix="/api/v1")

    active_user = {"user": _fake_user("buyer-1", role="founder")}

    def override_user():
        return active_user["user"]

    def override_db():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_current_user] = override_user
    app.dependency_overrides[get_sql_db] = override_db

    # Seed one under_review vendor owned by vendor-owner-1
    seed_db = SessionLocal()
    seeded = VendorProfile(
        id="vendor-seeded-1",
        owner_user_id="vendor-owner-1",
        business_name="FinTax Advisors",
        status="under_review",
        kyb_docs={
            "gst_certificate": {
                "vault_doc_id": "vdoc-secret-1",
                "original_filename": "gst.pdf",
                "mime_type": "application/pdf",
                "size_bytes": 120,
            }
        },
        portfolio=[{"id": "p1", "title": "Tax Audit", "attachment_vault_doc_id": "pdoc-1"}],
    )
    seed_db.add(seeded)
    seed_db.commit()
    seed_db.close()

    client = TestClient(app)

    # Non-admin blocked from admin queue, review, and admin KYB doc viewer
    assert client.get("/api/v1/vendors/admin/queue").status_code == 403
    assert client.post("/api/v1/vendors/admin/vendor-seeded-1/review", json={"action": "approve"}).status_code == 403
    assert client.get("/api/v1/vendors/admin/vendor-seeded-1/kyb-document/gst_certificate").status_code == 403

    # Buyer cannot view unverified vendor's portfolio file
    assert client.get("/api/v1/vendors/vendor-seeded-1/portfolio-file/pdoc-1").status_code == 403

    # Buyer's /me does not leak another vendor's profile
    me_resp = client.get("/api/v1/vendors/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["vendor"] is None

    # Switch to admin -> admin queue & doc viewer succeed
    active_user["user"] = _fake_user("admin-1", role="admin")
    q_resp = client.get("/api/v1/vendors/admin/queue?status_filter=under_review")
    assert q_resp.status_code == 200
    assert len(q_resp.json()["vendors"]) == 1

    fake_vdoc = SimpleNamespace(
        id="vdoc-secret-1",
        user_id="vendor-owner-1",
        title="GST",
        encrypted_file_path="vendor-owner-1/gst.pdf.enc",
        sha256_hash="b" * 64,
    )
    with (
        patch.object(vendors_api.VaultDocument, "get", AsyncMock(return_value=fake_vdoc)),
        patch.object(vendors_api.vault_service, "read_decrypted_file", return_value=b"%PDF-1.4 decrypted"),
        patch.object(vendors_api.vault_service, "log_vault_action", AsyncMock()),
    ):
        doc_resp = client.get("/api/v1/vendors/admin/vendor-seeded-1/kyb-document/gst_certificate")
    assert doc_resp.status_code == 200
    assert doc_resp.content == b"%PDF-1.4 decrypted"
    engine.dispose()
