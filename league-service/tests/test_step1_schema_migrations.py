import io
import os
import re
import sys
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from jose import jwt
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.api.vault_bridge import read_verified_company_for_vault  # noqa: E402
from app.auth import require_league_enabled, verify_internal_service_or_admin  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import bootstrap_database, create_league_engine  # noqa: E402
from app.models import (  # noqa: E402
    AuditLog,
    Backing,
    CreditWallet,
    EligibilityCheck,
    ENTRY_STATUSES,
    LeagueEntry,
    LeagueSeason,
    ScoreSnapshot,
    VerificationDocument,
)
from app.services.verified_company_share import get_verified_company_data  # noqa: E402
from main import app  # noqa: E402


EXPECTED_TABLES_AND_COLUMNS = {
    "league_season": {"id", "starts_on", "ends_on", "credits_per_user"},
    "league_entry": {"id", "season_id", "company_id", "status", "created_at"},
    "verification_document": {"id", "entry_id", "type", "file_ref", "status", "reviewed_by"},
    "eligibility_check": {"id", "entry_id", "gate", "passed", "checked_at"},
    "score_snapshot": {"id", "entry_id", "formula_version", "factor_points", "total", "created_at"},
    "credit_wallet": {"user_id", "season_id", "balance"},
    "backing": {"id", "user_id", "entry_id", "credits", "idempotency_key", "created_at"},
    "audit_log": {"id", "actor", "action", "target", "at"},
}


@pytest.fixture()
def migrated_db(tmp_path):
    db_file = tmp_path / "league_step1_test.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    alembic_cfg = Config(str(SERVICE_ROOT / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(SERVICE_ROOT / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    command.upgrade(alembic_cfg, "head")
    engine = create_league_engine(db_url)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    yield engine, Session, alembic_cfg, db_url
    engine.dispose()


def test_reversible_alembic_migrations_create_and_drop_all_tables(migrated_db):
    engine, _Session, alembic_cfg, _db_url = migrated_db
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())

    for table_name, expected_cols in EXPECTED_TABLES_AND_COLUMNS.items():
        assert table_name in tables, f"Missing table {table_name}"
        actual_cols = {col["name"] for col in inspector.get_columns(table_name)}
        missing = expected_cols - actual_cols
        assert not missing, f"Table {table_name} missing columns: {missing}"

    command.downgrade(alembic_cfg, "base")
    inspector_after_down = inspect(engine)
    remaining_tables = set(inspector_after_down.get_table_names())
    for table_name in EXPECTED_TABLES_AND_COLUMNS:
        assert table_name not in remaining_tables

    command.upgrade(alembic_cfg, "head")
    inspector_reup = inspect(engine)
    assert set(EXPECTED_TABLES_AND_COLUMNS).issubset(set(inspector_reup.get_table_names()))


def test_entry_statuses_and_unique_company_per_season(migrated_db):
    _engine, Session, _cfg, _url = migrated_db
    now = datetime.now(timezone.utc)
    season_id = uuid.uuid4()

    with Session() as db:
        season = LeagueSeason(
            id=season_id,
            starts_on=now,
            ends_on=now + timedelta(days=90),
            credits_per_user=1000,
        )
        db.add(season)
        db.commit()

        for idx, status_val in enumerate(ENTRY_STATUSES):
            db.add(
                LeagueEntry(
                    id=uuid.uuid4(),
                    season_id=season_id,
                    company_id=f"comp-{idx}",
                    status=status_val,
                    created_at=now,
                )
            )
        db.commit()

        # Invalid status rejected by CHECK constraint
        db.add(
            LeagueEntry(
                id=uuid.uuid4(),
                season_id=season_id,
                company_id="comp-bad-status",
                status="approved_unofficial",
                created_at=now,
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        # Duplicate company in the same season rejected
        db.add(
            LeagueEntry(
                id=uuid.uuid4(),
                season_id=season_id,
                company_id="comp-0",
                status="draft",
                created_at=now,
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()


def test_wallet_backing_and_foreign_key_constraints(migrated_db):
    _engine, Session, _cfg, _url = migrated_db
    now = datetime.now(timezone.utc)
    season_id = uuid.uuid4()
    entry_id = uuid.uuid4()

    with Session() as db:
        db.add(LeagueSeason(id=season_id, starts_on=now, ends_on=now + timedelta(days=90), credits_per_user=1000))
        db.add(LeagueEntry(id=entry_id, season_id=season_id, company_id="comp-alpha", status="eligible", created_at=now))
        db.commit()

        # One wallet per user per season + CHECK balance >= 0
        db.add(CreditWallet(user_id="user-1", season_id=season_id, balance=1000))
        db.commit()

        db.add(CreditWallet(user_id="user-1", season_id=season_id, balance=500))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        db.add(CreditWallet(user_id="user-neg", season_id=season_id, balance=-1))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        # Backing credits > 0 and unique (user_id, idempotency_key)
        db.add(
            Backing(
                id=uuid.uuid4(),
                user_id="user-1",
                entry_id=entry_id,
                credits=50,
                idempotency_key="idem-001",
                created_at=now,
            )
        )
        db.commit()

        db.add(
            Backing(
                id=uuid.uuid4(),
                user_id="user-1",
                entry_id=entry_id,
                credits=25,
                idempotency_key="idem-001",
                created_at=now,
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        db.add(
            Backing(
                id=uuid.uuid4(),
                user_id="user-1",
                entry_id=entry_id,
                credits=0,
                idempotency_key="idem-zero",
                created_at=now,
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        # Foreign key integrity on orphan document
        db.add(
            VerificationDocument(
                id=uuid.uuid4(),
                entry_id=uuid.uuid4(),
                type="incorporation_certificate",
                file_ref="enc://missing",
                status="pending",
                reviewed_by=None,
                created_at=now,
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()


def test_verified_company_sharing_excludes_credits_and_ineligible_entries(migrated_db, monkeypatch):
    _engine, Session, _cfg, _url = migrated_db
    now = datetime.now(timezone.utc)
    season_id = uuid.uuid4()
    eligible_entry_id = uuid.uuid4()
    draft_entry_id = uuid.uuid4()

    with Session() as db:
        db.add(LeagueSeason(id=season_id, starts_on=now, ends_on=now + timedelta(days=90), credits_per_user=1000))
        db.add(
            LeagueEntry(
                id=eligible_entry_id,
                season_id=season_id,
                company_id="comp-verified",
                company_name="Acme Robotics Pvt Ltd",
                dpiit_recognized=True,
                status="eligible",
                created_at=now,
            )
        )
        db.add(
            LeagueEntry(
                id=draft_entry_id,
                season_id=season_id,
                company_id="comp-draft",
                company_name="Draft Co",
                status="draft",
                created_at=now,
            )
        )
        db.add(
            VerificationDocument(
                id=uuid.uuid4(),
                entry_id=eligible_entry_id,
                type="incorporation_certificate",
                file_ref="enc://vault/doc1",
                status="verified",
                reviewed_by="admin-1",
                created_at=now,
            )
        )
        db.add(
            EligibilityCheck(
                id=uuid.uuid4(),
                entry_id=eligible_entry_id,
                gate="incorporated_company",
                passed=True,
                checked_at=now,
            )
        )
        db.add(
            ScoreSnapshot(
                id=uuid.uuid4(),
                entry_id=eligible_entry_id,
                formula_version=1,
                factor_points={"funding": 15.0},
                total=Decimal("60.8"),
                created_at=now,
            )
        )
        db.add(CreditWallet(user_id="backer-1", season_id=season_id, balance=900))
        db.add(
            Backing(
                id=uuid.uuid4(),
                user_id="backer-1",
                entry_id=eligible_entry_id,
                credits=100,
                idempotency_key="idem-bridge-check",
                created_at=now,
            )
        )
        db.add(AuditLog(id=uuid.uuid4(), actor="admin-1", action="verify", target="comp-verified", at=now))
        db.commit()

        # Draft/unverified companies must not be shared
        assert get_verified_company_data(db, "comp-draft") is None

        shared = get_verified_company_data(db, "comp-verified")
        assert shared is not None
        assert shared["company_id"] == "comp-verified"
        assert shared["status"] == "eligible"
        serialized_keys = set(shared.keys())
        assert "credits" not in serialized_keys
        assert "balance" not in serialized_keys
        assert "backing" not in serialized_keys
        assert "payment" not in serialized_keys
        assert "factor_points" not in serialized_keys

        # Verify FastAPI route wiring attaches feature-flag & auth guards
        bridge_routes = [r for r in app.routes if getattr(r, "path", "") == "/internal/league/verified-companies/{company_id}"]
        assert len(bridge_routes) == 1
        dep_calls = [d.dependency for d in bridge_routes[0].dependencies]
        assert require_league_enabled in dep_calls
        assert verify_internal_service_or_admin in dep_calls

        # Explicit LEAGUE_ENABLED=false returns 404 even with valid internal token
        monkeypatch.setenv("LEAGUE_ENABLED", "false")
        monkeypatch.setenv("LEAGUE_INTERNAL_TOKEN", "vault-bridge-secret")
        with pytest.raises(HTTPException) as exc_disabled:
            require_league_enabled()
        assert exc_disabled.value.status_code == 404

        monkeypatch.setenv("LEAGUE_ENABLED", "true")
        require_league_enabled()
        verify_internal_service_or_admin(x_league_internal_token="vault-bridge-secret", credentials=None)
        payload = read_verified_company_for_vault("comp-verified", db=db)
        assert payload["company_id"] == "comp-verified"
        assert "credits" not in payload
        assert "payments" not in payload

        # Admin JWT permitted; founder JWT rejected with 403
        admin_token = jwt.encode(
            {"sub": "admin-1", "role": "admin"},
            get_settings().jwt_secret,
            algorithm=get_settings().jwt_algorithm,
        )
        founder_token = jwt.encode(
            {"sub": "founder-1", "role": "founder"},
            get_settings().jwt_secret,
            algorithm=get_settings().jwt_algorithm,
        )
        verify_internal_service_or_admin(
            x_league_internal_token=None,
            credentials=HTTPAuthorizationCredentials(scheme="Bearer", credentials=admin_token),
        )
        with pytest.raises(HTTPException) as exc_forbidden:
            verify_internal_service_or_admin(
                x_league_internal_token=None,
                credentials=HTTPAuthorizationCredentials(scheme="Bearer", credentials=founder_token),
            )
        assert exc_forbidden.value.status_code == 403


def test_postgresql_offline_sql_generation(capsys):
    alembic_cfg = Config(str(SERVICE_ROOT / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(SERVICE_ROOT / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", "postgresql://postgres:postgres@localhost:5432/league_db")

    command.upgrade(alembic_cfg, "head", sql=True)
    command.downgrade(alembic_cfg, "head:base", sql=True)
    generated = capsys.readouterr().out
    assert "CREATE TABLE league_season" in generated
    assert "CREATE TABLE credit_wallet" in generated
    assert "CHECK (balance >= 0)" in generated
    assert "CHECK (credits > 0)" in generated
    assert "DROP TABLE league_season" in generated


def test_feature_flag_defaults_and_no_banned_terms(monkeypatch):
    monkeypatch.delenv("LEAGUE_SHOW_FUNDING", raising=False)
    monkeypatch.setenv("LEAGUE_ENABLED", "false")
    settings_off = get_settings()
    assert settings_off.league_enabled is False
    assert settings_off.league_show_funding is False

    monkeypatch.delenv("LEAGUE_ENABLED", raising=False)
    settings = get_settings()
    assert settings.league_enabled is True
    assert settings.league_show_funding is False

    banned_re = re.compile(r"\b(ipo|stock|stocks|share|shares|bond|bonds|invest|investing|share price)\b", re.IGNORECASE)
    for py_file in (SERVICE_ROOT / "app").rglob("*.py"):
        text = py_file.read_text(encoding="utf-8")
        cleaned = re.sub(r"Not an investment", "", text, flags=re.IGNORECASE)
        matches = banned_re.findall(cleaned)
        assert not matches, f"Banned terms {matches} found in {py_file}"


def test_bootstrap_database_creates_tables_and_active_season(tmp_path):
    db_file = tmp_path / "bootstrapped.db"
    db_url = f"sqlite:///{db_file.as_posix()}"
    bootstrap_database(db_url)
    bootstrap_database(db_url)  # Idempotent second run

    eng = create_league_engine(db_url)
    try:
        Session = sessionmaker(autocommit=False, autoflush=False, bind=eng)
        with Session() as db:
            seasons = db.query(LeagueSeason).all()
            assert len(seasons) == 1
            assert seasons[0].credits_per_user == 1000
    finally:
        eng.dispose()
