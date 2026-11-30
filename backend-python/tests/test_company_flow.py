import os
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

# Ensure test import never touches production Postgres
os.environ.setdefault("DATABASE_URL", "sqlite:///:memory:")

from app.database import Base  # noqa: E402
from app.models.company import Company  # noqa: E402
from app.api.v1.companies import (  # noqa: E402
    CompanyAdminReviewRequest,
    CompanyCreateRequest,
    CompanyUpdateRequest,
    admin_review_company,
    get_active_company,
    get_company,
    list_my_companies,
    register_company,
    resolve_user_company,
    set_default_company,
    update_company,
)
from app.api.v1.funding import CampaignCreate  # noqa: E402
from app.api.v1.fundraise import FundraiseApplicationCreate  # noqa: E402
from app.services import vault_service  # noqa: E402


@pytest.fixture()
def db_session():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine, tables=[Company.__table__])
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _make_user(user_id: str, role: str = "founder"):
    return SimpleNamespace(id=user_id, role=role, kyb_verified=False, vetting_badge=False)


def _sample_company_payload(name: str, cin: str, set_as_default: bool = True) -> CompanyCreateRequest:
    return CompanyCreateRequest(
        company_name=name,
        legal_entity_name=f"{name} Private Limited",
        entity_type="Private Limited",
        cin_or_ein=cin,
        sector="FinTech",
        stage="Seed",
        country="India",
        profile_summary="Canonical startup profile for FounderHQ.",
        primary_contact_name="Aarav Mehta",
        primary_contact_email="aarav@example.com",
        primary_contact_phone="+919876543210",
        primary_contact_role="Founder & CEO",
        set_as_default=set_as_default,
    )


def test_company_registration_multiple_and_default_switch(db_session):
    founder = _make_user("founder-1", "founder")
    other = _make_user("founder-2", "founder")

    first = register_company(
        _sample_company_payload("NovaPay Labs", "u72200dl2026ptc100001", set_as_default=False),
        user=founder,
        db=db_session,
    )
    assert first["is_default"] is True
    assert first["cin_or_ein"] == "U72200DL2026PTC100001"
    assert first["kyb_status"] == "unverified"

    second = register_company(
        _sample_company_payload("NovaPay Robotics", "u72200dl2026ptc100002", set_as_default=True),
        user=founder,
        db=db_session,
    )
    assert second["is_default"] is True

    listing = list_my_companies(user=founder, db=db_session)
    assert len(listing["companies"]) == 2
    assert listing["active_company"]["id"] == second["id"]

    # Switch default back to the first company
    switched = set_default_company(first["id"], user=founder, db=db_session)
    assert switched["is_default"] is True
    active = get_active_company(user=founder, db=db_session)
    assert active["id"] == first["id"]

    # Update mutable company fields cleanly
    updated = update_company(
        first["id"],
        CompanyUpdateRequest(sector="DeepTech / AI", cin_or_ein="u72200dl2026ptc999999"),
        user=founder,
        db=db_session,
    )
    assert updated["sector"] == "DeepTech / AI"
    assert updated["cin_or_ein"] == "U72200DL2026PTC999999"

    # Non-owner access must raise 403
    for fn in (
        lambda: get_company(first["id"], user=other, db=db_session),
        lambda: set_default_company(first["id"], user=other, db=db_session),
        lambda: resolve_user_company(db_session, other, first["id"]),
    ):
        with pytest.raises(HTTPException) as exc_info:
            fn()
        assert exc_info.value.status_code == 403


def test_admin_review_updates_kyb_and_kyc(db_session):
    founder = _make_user("founder-1", "founder")
    admin = _make_user("admin-1", "admin")

    company = register_company(
        _sample_company_payload("AgriSense AI", "U72200KA2026PTC200001"),
        user=founder,
        db=db_session,
    )
    reviewed = admin_review_company(
        company["id"],
        CompanyAdminReviewRequest(
            kyb_status="verified",
            kyc_status="verified",
            verification_notes="MCA incorporation and PAN matched.",
        ),
        user=admin,
        db=db_session,
    )
    assert reviewed["kyb_status"] == "verified"
    assert reviewed["kyc_status"] == "verified"
    assert reviewed["verification_notes"] == "MCA incorporation and PAN matched."


def test_vault_encryption_roundtrip(tmp_path, monkeypatch):
    monkeypatch.setattr(vault_service, "VAULT_STORAGE_BASE", tmp_path)
    secret_pdf = b"%PDF-1.4\n%FounderHQ Confidential MCA Document\n"

    rel_path, sha256_hex, size = vault_service.save_encrypted_file(
        user_id="founder-1",
        filename="cert_incorporation.pdf",
        data=secret_pdf,
    )
    assert size == len(secret_pdf)

    stored_path = tmp_path / rel_path
    assert stored_path.exists()
    on_disk = stored_path.read_bytes()
    assert b"Confidential MCA Document" not in on_disk

    decrypted = vault_service.read_decrypted_file(
        user_id="founder-1",
        relative_path=rel_path,
        expected_hash=sha256_hex,
    )
    assert decrypted == secret_pdf


def test_fundraise_and_funding_schemas_accept_canonical_company_id():
    fundraise_req = FundraiseApplicationCreate(
        company_id="company-uuid-123",
        problem_statement="Enterprise supply chain delays",
        solution_description="Autonomous demand forecasting engine",
        target_market="India Manufacturing SMBs",
        revenue_model="B2B SaaS Subscription",
        pitch_deck_url="https://example.com/deck.pdf",
        funding_goal_soft_cap=2500000.0,
        funding_goal_hard_cap=5000000.0,
        round_type="safe",
        safe_valuation_cap=40000000.0,
    )
    assert fundraise_req.company_id == "company-uuid-123"
    assert fundraise_req.company_name is None

    campaign_req = CampaignCreate(
        company_id="company-uuid-123",
        title="Seed SAFE Round",
        description="Scaling AI procurement workflows.",
        funding_goal=5000000.0,
        equity_offered=10.0,
        use_of_funds=[
            {"label": "product", "pct": 50},
            {"label": "gtm", "pct": 30},
            {"label": "reserve", "pct": 20},
        ],
        tranches=[
            {"label": "Close", "pct": 40},
            {"label": "Milestone 1", "pct": 60},
        ],
        documents=[
            {"name": "Cap Table", "file_url": "https://example.com/cap.pdf", "category": "cap_table"},
            {"name": "MIS", "file_url": "https://example.com/mis.pdf", "category": "financials"},
        ],
    )
    assert campaign_req.company_id == "company-uuid-123"
    assert campaign_req.company_name is None
