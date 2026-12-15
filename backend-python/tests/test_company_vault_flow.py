from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
import sys
from pathlib import Path

from fastapi import HTTPException
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.database import Base
from app.models.company import Company
from app.api.v1 import companies as companies_api
from app.api.v1 import funding as funding_api
from app.api.v1 import fundraise as fundraise_api
from app.api.v1 import league as league_api


def _await(coro):
    """Drive a coroutine whose awaits resolve immediately without creating an OS event loop."""
    try:
        coro.send(None)
    except StopIteration as stop:
        return stop.value
    raise RuntimeError("Coroutine yielded pending future in synchronous test harness")


def _make_sqlite_db():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine, tables=[Company.__table__])
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    return SessionLocal()


def _fake_user(user_id="user-1", role="founder"):
    return SimpleNamespace(
        id=user_id,
        name="Aarav Mehta",
        email="aarav@acmerobotics.in",
        role=role,
        company="Acme Robotics",
        reg_number="U72900KA2024PTC123456",
        kyb_verified=False,
        vetting_badge=False,
        phone="+91-9900011122",
    )


def _fake_vault_doc(doc_id="vdoc-1", user_id="user-1", filename="incorp.pdf"):
    return SimpleNamespace(
        id=doc_id,
        user_id=user_id,
        title=filename,
        filename=filename,
        mime_type="application/pdf",
        file_size=12345,
        encrypted_file_path=f"{user_id}/enc_{filename}.enc",
        sha256_hash="a" * 64,
        is_secret_note=False,
    )


def test_company_registration_multi_entity_default_and_vault_linking():
    db = _make_sqlite_db()
    user = _fake_user()

    c1 = companies_api.register_company(
        companies_api.CompanyCreateRequest(
            company_name="Acme Robotics",
            legal_entity_name="Acme Robotics Pvt Ltd",
            cin_or_ein="U72900KA2024PTC111111",
            primary_contact_name="Aarav Mehta",
            primary_contact_email="aarav@acme.in",
            primary_contact_phone="+91-9900011122",
        ),
        user=user,
        db=db,
    )
    assert c1["is_default"] is True
    assert c1["kyb_status"] == "unverified"

    c2 = companies_api.register_company(
        companies_api.CompanyCreateRequest(
            company_name="Acme AI Labs",
            legal_entity_name="Acme AI Labs Pvt Ltd",
            cin_or_ein="U72900KA2025PTC222222",
            primary_contact_name="Aarav Mehta",
            primary_contact_email="aarav@acmeai.in",
            primary_contact_phone="+91-9900011122",
            set_as_default=False,
        ),
        user=user,
        db=db,
    )
    assert c2["is_default"] is False
    assert companies_api.resolve_user_company(db, user, None).id == c1["id"]

    # Switch default to second company
    companies_api.set_default_company(c2["id"], user=user, db=db)
    assert companies_api.resolve_user_company(db, user, None).id == c2["id"]

    # Link Vault document onto c1
    vdoc = _fake_vault_doc("vdoc-incorp", user.id, "certificate.pdf")
    with patch.object(companies_api.VaultDocument, "get", AsyncMock(return_value=vdoc)), patch.object(
        companies_api.vault_service, "log_vault_action", AsyncMock()
    ) as audit_mock:
        linked = _await(
            companies_api.link_company_vault_document(
                c1["id"],
                companies_api.LinkVaultDocumentRequest(doc_type="cert_incorporation", vault_doc_id="vdoc-incorp"),
                user=user,
                db=db,
            )
        )
    assert linked["compliance_docs"]["cert_incorporation"]["vault_doc_id"] == "vdoc-incorp"
    assert linked["kyb_status"] == "pending"
    audit_mock.assert_awaited_once()
    db.close()


def test_funding_campaign_resolves_company_and_vault_docs():
    db = _make_sqlite_db()
    user = _fake_user()
    c1 = companies_api.register_company(
        companies_api.CompanyCreateRequest(
            company_name="Acme Robotics",
            legal_entity_name="Acme Robotics Pvt Ltd",
            cin_or_ein="U72900KA2024PTC111111",
            sector="Robotics",
            stage="Seed",
            primary_contact_name="Aarav Mehta",
            primary_contact_email="aarav@acme.in",
            primary_contact_phone="+91-9900011122",
        ),
        user=user,
        db=db,
    )
    # Mark company KYB verified and link cert_incorporation from Vault
    row = db.query(Company).filter(Company.id == c1["id"]).first()
    row.kyb_status = "verified"
    row.compliance_docs = {
        "cert_incorporation": {
            "vault_doc_id": "vdoc-cert",
            "original_filename": "cert.pdf",
            "sha256_hash": "b" * 64,
        }
    }
    db.commit()

    docs_by_id = {
        "vdoc-cert": _fake_vault_doc("vdoc-cert", user.id, "cert.pdf"),
        "vdoc-cap": _fake_vault_doc("vdoc-cap", user.id, "captable.xlsx"),
        "vdoc-fin": _fake_vault_doc("vdoc-fin", user.id, "financials.xlsx"),
        "vdoc-deck": _fake_vault_doc("vdoc-deck", user.id, "deck.pdf"),
    }

    captured_campaign = {}
    captured_dealroom = {}

    class FakeCampaign:
        def __init__(self, **kwargs):
            self.id = "camp-1"
            self._kwargs = kwargs
            self.__dict__.update(kwargs)
            captured_campaign.update(kwargs)

        async def insert(self):
            return self

        def model_dump(self):
            return {"id": self.id, **self._kwargs}

    class FakeDealRoom:
        def __init__(self, **kwargs):
            self.__dict__.update(kwargs)
            captured_dealroom.update(kwargs)

        async def insert(self):
            return self

    body = funding_api.CampaignCreate(
        title="Seed SAFE",
        description="Warehouse automation",
        pitch_deck_vault_doc_id="vdoc-deck",
        funding_goal=5000000.0,
        equity_offered=10.0,
        valuation=50000000.0,
        min_investment=100000.0,
        max_investment=1000000.0,
        use_of_funds=[
            {"label": "product", "pct": 40},
            {"label": "gtm", "pct": 25},
            {"label": "hiring", "pct": 20},
            {"label": "operations", "pct": 10},
            {"label": "reserve", "pct": 5},
        ],
        tranches=[
            {"label": "Phase 1", "pct": 50},
            {"label": "Phase 2", "pct": 50},
        ],
        documents=[
            {"name": "Cap Table", "vault_doc_id": "vdoc-cap", "category": "cap_table"},
            {"name": "Financial Model", "vault_doc_id": "vdoc-fin", "category": "financials"},
        ],
    )

    async def _fake_get_doc(doc_id):
        return docs_by_id.get(doc_id)

    with patch.object(companies_api.VaultDocument, "get", side_effect=_fake_get_doc), patch.object(
        companies_api.vault_service, "log_vault_action", AsyncMock()
    ), patch.object(funding_api, "Campaign", FakeCampaign), patch.object(
        funding_api, "DealRoom", FakeDealRoom
    ), patch.object(funding_api.cache_service, "delete", AsyncMock()):
        res = _await(funding_api.create_campaign(body, user=user, db=db))

    assert res["id"] == "camp-1"
    assert captured_campaign["company_id"] == c1["id"]
    assert captured_campaign["company_name"] == "Acme Robotics"
    assert captured_campaign["pitch_deck_url"] == "/api/v1/vault/documents/vdoc-deck/download"
    categories = {d["category"]: d["file_url"] for d in captured_campaign["documents"]}
    assert categories["mca"] == "/api/v1/vault/documents/vdoc-cert/download"
    assert categories["cap_table"] == "/api/v1/vault/documents/vdoc-cap/download"
    assert len(captured_dealroom["documents"]) == 3
    db.close()


def test_league_attach_vault_document_forwards_decrypted_bytes():
    user = _fake_user()
    vdoc = _fake_vault_doc("vdoc-league", user.id, "incorporation.pdf")
    req = MagicMock()
    req.headers = {"authorization": "Bearer tok-123"}

    mock_response = MagicMock()
    mock_response.content = b'{"status":"uploaded"}'
    mock_response.status_code = 200
    mock_response.headers = {"content-type": "application/json"}

    post_mock = AsyncMock(return_value=mock_response)

    class FakeAsyncClient:
        async def __aenter__(self):
            return SimpleNamespace(post=post_mock)

        async def __aexit__(self, *_):
            return False

    with patch.object(companies_api.VaultDocument, "get", AsyncMock(return_value=vdoc)), patch.object(
        companies_api.vault_service, "log_vault_action", AsyncMock()
    ), patch.object(
        league_api.vault_service, "read_decrypted_file", return_value=b"%PDF-1.7-secret"
    ), patch.object(league_api.httpx, "AsyncClient", return_value=FakeAsyncClient()):
        resp = _await(
            league_api.attach_vault_document_to_league(
                "entry-99",
                league_api.AttachVaultDocumentRequest(doc_type="incorporation", vault_doc_id="vdoc-league"),
                req,
                user=user,
            )
        )

    assert resp.status_code == 200
    post_mock.assert_awaited_once()
    call_kwargs = post_mock.call_args.kwargs
    assert call_kwargs["data"] == {"doc_type": "incorporation"}
    assert call_kwargs["files"]["file"][0] == "incorporation.pdf"
    assert call_kwargs["files"]["file"][1] == b"%PDF-1.7-secret"


def test_fundraise_requires_company_when_missing():
    db = _make_sqlite_db()
    user = _fake_user()
    fake_sub = SimpleNamespace(plan="pro", status="active")
    original_query = db.query

    class SubQueryMock:
        def filter(self, *_):
            return self

        def first(self):
            return fake_sub

    def fake_query(model):
        if model.__name__ == "Subscription":
            return SubQueryMock()
        return original_query(model)

    db.query = fake_query
    body = fundraise_api.FundraiseApplicationCreate(
        funding_goal_soft_cap=100000,
        funding_goal_hard_cap=500000,
        round_type="equity",
        equity_offered=10,
        pitch_deck_vault_doc_id="vdoc-1",
    )
    with pytest.raises(HTTPException) as exc:
        _await(fundraise_api.submit_application(body, user=user, db=db))
    assert exc.value.status_code == 400
    assert "My Company" in exc.value.detail
    db.close()


def test_league_entry_syncs_verified_company_kyb_and_notifies_admins():
    db = _make_sqlite_db()
    user = _fake_user()
    c1 = companies_api.register_company(
        companies_api.CompanyCreateRequest(
            company_name="Acme Robotics",
            legal_entity_name="Acme Robotics Pvt Ltd",
            cin_or_ein="U72900KA2024PTC111111",
            sector="Robotics",
            stage="Seed",
            primary_contact_name="Aarav Mehta",
            primary_contact_email="aarav@acme.in",
            primary_contact_phone="+91-9900011122",
        ),
        user=user,
        db=db,
    )
    row = db.query(Company).filter(Company.id == c1["id"]).first()
    row.kyb_status = "verified"
    row.kyc_status = "verified"
    db.commit()

    payload_bytes = (
        f'{{"company_id": "{c1["id"]}", "company_name": "Acme Robotics", "submit": true}}'
    ).encode("utf-8")
    req = MagicMock()
    req.headers = {"authorization": "Bearer user-tok", "content-type": "application/json"}
    req.query_params = {}
    req.body = AsyncMock(return_value=payload_bytes)

    entry_resp = MagicMock()
    entry_resp.status_code = 200
    entry_resp.headers = {"content-type": "application/json"}
    entry_resp.json.return_value = {
        "id": "entry-123",
        "company_id": c1["id"],
        "company_name": "Acme Robotics",
        "status": "submitted",
        "kyb_verified": False,
        "founder_kyc_verified": False,
        "eligibility_gates": {"kyb_passed": False, "founder_kyc_passed": False},
    }

    sync_resp = MagicMock()
    sync_resp.status_code = 200
    sync_resp.json.return_value = {
        "entry_id": "entry-123",
        "entry_status": "submitted",
        "eligibility_gates": {"kyb_passed": True, "founder_kyc_passed": True},
    }

    post_mock = AsyncMock(side_effect=[entry_resp, sync_resp])

    class FakeAsyncClient:
        async def __aenter__(self):
            return SimpleNamespace(post=post_mock)

        async def __aexit__(self, *_):
            return False

    with patch.object(league_api.httpx, "AsyncClient", return_value=FakeAsyncClient()), patch.object(
        league_api, "_schedule_admin_league_alert"
    ) as alert_mock:
        resp = _await(league_api.upsert_league_entry(req, user=user, db=db))

    assert resp.status_code == 200
    assert post_mock.await_count == 2
    sync_call = post_mock.call_args_list[1]
    assert "/admin/league/entries/entry-123/verify-metrics" in sync_call.args[0]
    assert sync_call.kwargs["json"] == {"kyb_passed": True, "founder_kyc_passed": True}
    alert_mock.assert_called_once_with(user, "Acme Robotics", "entry-123")
    db.close()


def test_admin_fetch_league_entries_surfaces_error_on_unreachable_service():
    from app.api.v1 import admin as admin_api

    class FailingAsyncClient:
        async def __aenter__(self):
            return SimpleNamespace(get=AsyncMock(side_effect=league_api.httpx.ConnectError("connection refused")))

        async def __aexit__(self, *_):
            return False

    with patch.object(admin_api.httpx, "AsyncClient", return_value=FailingAsyncClient()):
        entries, err = _await(admin_api._fetch_league_admin_entries())

    assert entries == []
    assert err is not None
    assert "unreachable" in err.lower()


def test_proxy_league_admin_forwards_role_claim_in_jwt():
    from jose import jwt as jose_jwt
    from app.auth import ALGORITHM, SECRET_KEY

    admin_user = _fake_user(user_id="admin-99", role="admin")
    req = MagicMock()
    req.method = "GET"
    req.headers = {"authorization": "Bearer legacy-roleless-token"}
    req.query_params = {}
    req.body = AsyncMock(return_value=b"")

    mock_response = MagicMock()
    mock_response.content = b"[]"
    mock_response.status_code = 200
    mock_response.headers = {"content-type": "application/json"}
    req_mock = AsyncMock(return_value=mock_response)

    class FakeAsyncClient:
        async def __aenter__(self):
            return SimpleNamespace(request=req_mock)

        async def __aexit__(self, *_):
            return False

    with patch.object(league_api.httpx, "AsyncClient", return_value=FakeAsyncClient()):
        resp = _await(league_api.proxy_league_admin("entries", req, admin=admin_user))

    assert resp.status_code == 200
    forwarded_auth = req_mock.call_args.kwargs["headers"]["authorization"]
    assert forwarded_auth.startswith("Bearer ")
    decoded = jose_jwt.decode(forwarded_auth.split(" ", 1)[1], SECRET_KEY, algorithms=[ALGORITHM])
    assert decoded["sub"] == "admin-99"
    assert decoded["role"] == "admin"
