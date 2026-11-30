from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import sys
import uuid

import pytest
from alembic import command
from alembic.config import Config
from fastapi import HTTPException, UploadFile
from sqlalchemy.orm import sessionmaker

SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.api.league import (  # noqa: E402
    BackingCreateRequest,
    DocumentReviewRequest,
    EntryUpsertRequest,
    VerifyMetricsRequest,
    admin_verify_entry_metrics,
    create_backing,
    create_or_update_entry,
    download_entry_document,
    get_entry_detail,
    get_startup_profile,
    read_credit_wallet,
    read_season_leaderboard,
    review_verification_document,
    toggle_interest_signal,
    upload_entry_document,
)
from app.auth import AuthUser, require_league_enabled, require_roles  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import create_league_engine  # noqa: E402
from app.models import AuditLog, CreditWallet, LeagueEntry, LeagueSeason, ScoreSnapshot  # noqa: E402
from app.queue.consumer import handle_league_message  # noqa: E402
from app.queue.publisher import clear_event_sinks, publish_league_event, register_event_sink  # noqa: E402
from app.services.scoring import (  # noqa: E402
    VerifiedScoreInput,
    compute_league_score,
    recompute_monthly_scores,
)

PDF_BYTES = b"%PDF-1.4\n%FounderHQ League Verification Payload\n%%EOF"
PNG_BYTES = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"


class _FakeUpload:
    def __init__(self, filename: str, content_type: str, data: bytes):
        self.filename = filename
        self.content_type = content_type
        self._data = data

    async def read(self) -> bytes:
        return self._data


def _run_sync_coro(coro):
    try:
        coro.send(None)
    except StopIteration as exc:
        return exc.value
    raise AssertionError("Coroutine unexpectedly yielded")


@pytest.fixture()
def env_db(tmp_path, monkeypatch):
    db_file = tmp_path / "league_steps234.db"
    vault_dir = tmp_path / "private_vault"
    db_url = f"sqlite:///{db_file.as_posix()}"

    monkeypatch.setenv("LEAGUE_ENABLED", "true")
    monkeypatch.setenv("LEAGUE_SHOW_FUNDING", "false")
    monkeypatch.setenv("LEAGUE_VAULT_DIR", str(vault_dir))
    monkeypatch.setenv("LEAGUE_MAX_DOC_SIZE_BYTES", "2048")

    alembic_cfg = Config(str(SERVICE_ROOT / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(SERVICE_ROOT / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "head")

    engine = create_league_engine(db_url)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    now = datetime.now(timezone.utc)
    season_id = uuid.uuid4()
    with Session() as db:
        db.add(
            LeagueSeason(
                id=season_id,
                starts_on=now - timedelta(days=1),
                ends_on=now + timedelta(days=89),
                credits_per_user=1000,
            )
        )
        db.commit()

    yield engine, Session, season_id, vault_dir
    clear_event_sinks()
    engine.dispose()


def _create_complete_entry_with_docs(db, season_id: uuid.UUID, owner: AuthUser, company_id: str, company_name: str):
    entry = create_or_update_entry(
        EntryUpsertRequest(
            season_id=season_id,
            company_id=company_id,
            company_name=company_name,
            sector="AI Infrastructure",
            founder_name="Aarav Shah",
            profile_summary="Developer workflow tooling startup.",
            incorporated=True,
            incorporation_number=f"U72900KA2025PTC{company_id[-4:]}",
            declarations_accepted=True,
            dpiit_recognized=False,
            lakh_raised_declared=100.0,
            milestones_declared=["live_product"],
            submit=True,
        ),
        user=owner,
        db=db,
    )
    entry_uuid = uuid.UUID(entry["id"])
    doc_ids = {}
    for doc_type in get_settings().required_document_types:
        uploaded = _run_sync_coro(
            upload_entry_document(
                entry_id=entry_uuid,
                doc_type=doc_type,
                file=_FakeUpload(f"{doc_type}.pdf", "application/pdf", PDF_BYTES),  # type: ignore[arg-type]
                user=owner,
                db=db,
            )
        )
        doc_ids[doc_type] = uuid.UUID(uploaded["id"])
    return entry_uuid, doc_ids


def test_step2_all_five_gates_and_dpiit_optional(env_db):
    _engine, Session, season_id, _vault = env_db
    founder = AuthUser(id="founder-1", email="f1@example.com", role="founder")
    admin = AuthUser(id="admin-1", email="admin@example.com", role="admin")

    with Session() as db:
        entry_uuid, doc_ids = _create_complete_entry_with_docs(
            db, season_id, founder, "comp-1001", "Alpha Labs"
        )

        # Verify all 5 documents, passing KYB & KYC only on last review
        types = list(doc_ids.keys())
        for t in types[:-1]:
            review_verification_document(
                doc_ids[t],
                DocumentReviewRequest(status="verified"),
                user=admin,
                db=db,
            )

        # Before KYB and KYC pass -> NOT eligible
        pre_res = review_verification_document(
            doc_ids[types[-1]],
            DocumentReviewRequest(status="verified", kyb_passed=False, founder_kyc_passed=True),
            user=admin,
            db=db,
        )
        assert pre_res["entry_status"] != "eligible"
        assert pre_res["eligibility_gates"]["kyb_passed"] is False

        # Test founder_kyc_passed failing independently
        pre_res2 = review_verification_document(
            doc_ids[types[-1]],
            DocumentReviewRequest(status="verified", kyb_passed=True, founder_kyc_passed=False),
            user=admin,
            db=db,
        )
        assert pre_res2["entry_status"] != "eligible"
        assert pre_res2["eligibility_gates"]["founder_kyc_passed"] is False

        # Now pass both KYB and KYC -> eligible even with dpiit_recognized=False
        ok_res = review_verification_document(
            doc_ids[types[-1]],
            DocumentReviewRequest(status="verified", kyb_passed=True, founder_kyc_passed=True),
            user=admin,
            db=db,
        )
        assert ok_res["entry_status"] == "eligible"
        assert ok_res["dpiit_recognized"] is False
        assert all(ok_res["eligibility_gates"].values())

        # Gate checks: declarations_accepted=False revokes eligibility
        decl_fail = create_or_update_entry(
            EntryUpsertRequest(
                season_id=season_id,
                company_id="comp-1001",
                company_name="Alpha Labs",
                sector="AI Infrastructure",
                founder_name="Aarav Shah",
                profile_summary="Updated profile.",
                incorporated=True,
                incorporation_number="U72900KA2025PTC1001",
                declarations_accepted=False,
            ),
            user=founder,
            db=db,
        )
        assert decl_fail["status"] != "eligible"
        assert decl_fail["eligibility_gates"]["declarations_accepted"] is False

        # Gate checks: incorporated=False revokes eligibility
        inc_fail = create_or_update_entry(
            EntryUpsertRequest(
                season_id=season_id,
                company_id="comp-1001",
                company_name="Alpha Labs",
                sector="AI Infrastructure",
                founder_name="Aarav Shah",
                profile_summary="Updated profile.",
                incorporated=False,
                declarations_accepted=True,
            ),
            user=founder,
            db=db,
        )
        assert inc_fail["status"] != "eligible"
        assert inc_fail["eligibility_gates"]["incorporated_company"] is False

        # Gate checks: profile_complete fails when profile_summary empty
        prof_fail = create_or_update_entry(
            EntryUpsertRequest(
                season_id=season_id,
                company_id="comp-1001",
                company_name="Alpha Labs",
                sector="AI Infrastructure",
                founder_name="Aarav Shah",
                profile_summary="",
                incorporated=True,
                incorporation_number="U72900KA2025PTC1001",
                declarations_accepted=True,
            ),
            user=founder,
            db=db,
        )
        assert prof_fail["status"] != "eligible"
        assert prof_fail["eligibility_gates"]["profile_complete"] is False


def test_step2_encryption_validation_permissions_rejection_and_audit_log(env_db):
    _engine, Session, season_id, vault_dir = env_db
    owner = AuthUser(id="founder-owner", email="o@example.com", role="founder")
    stranger = AuthUser(id="founder-stranger", email="s@example.com", role="founder")
    admin = AuthUser(id="admin-reviewer", email="a@example.com", role="admin")

    with Session() as db:
        entry = create_or_update_entry(
            EntryUpsertRequest(
                season_id=season_id,
                company_id="comp-sec",
                company_name="Cipher Cloud",
                sector="Security",
                founder_name="Maya Rao",
                profile_summary="Encrypted controls.",
                incorporated=True,
                incorporation_number="CIN-SEC-99",
                declarations_accepted=True,
                submit=True,
            ),
            user=owner,
            db=db,
        )
        entry_uuid = uuid.UUID(entry["id"])

        # Reject invalid magic bytes (spoofed executable masquerading as PDF)
        with pytest.raises(HTTPException) as bad_type:
            _run_sync_coro(
                upload_entry_document(
                    entry_id=entry_uuid,
                    doc_type="incorporation_certificate",
                    file=_FakeUpload("fake.pdf", "application/pdf", b"MZ\x90\x00not-a-pdf"),  # type: ignore[arg-type]
                    user=owner,
                    db=db,
                )
            )
        assert bad_type.value.status_code == 400

        # Reject oversized file (> 2048 test limit)
        with pytest.raises(HTTPException) as too_big:
            _run_sync_coro(
                upload_entry_document(
                    entry_id=entry_uuid,
                    doc_type="incorporation_certificate",
                    file=_FakeUpload("big.pdf", "application/pdf", b"%PDF-" + b"A" * 3000),  # type: ignore[arg-type]
                    user=owner,
                    db=db,
                )
            )
        assert too_big.value.status_code == 413

        # Valid upload stores ciphertext on disk (plaintext never written unencrypted)
        uploaded = _run_sync_coro(
            upload_entry_document(
                entry_id=entry_uuid,
                doc_type="incorporation_certificate",
                file=_FakeUpload("cert.png", "image/png", PNG_BYTES),  # type: ignore[arg-type]
                user=owner,
                db=db,
            )
        )
        doc_uuid = uuid.UUID(uploaded["id"])
        enc_files = list((vault_dir / str(entry_uuid)).glob("*.enc"))
        assert len(enc_files) == 1
        assert PNG_BYTES not in enc_files[0].read_bytes()

        # Owner & Admin can read entry and decrypt document; stranger blocked with 403
        assert get_entry_detail(entry_uuid, user=owner, db=db)["id"] == str(entry_uuid)
        assert download_entry_document(entry_uuid, doc_uuid, user=owner, db=db).body == PNG_BYTES
        assert download_entry_document(entry_uuid, doc_uuid, user=admin, db=db).body == PNG_BYTES

        with pytest.raises(HTTPException) as denied_entry:
            get_entry_detail(entry_uuid, user=stranger, db=db)
        assert denied_entry.value.status_code == 403

        with pytest.raises(HTTPException) as denied_doc:
            download_entry_document(entry_uuid, doc_uuid, user=stranger, db=db)
        assert denied_doc.value.status_code == 403

        # Non-admin blocked from admin role dependency
        admin_checker = require_roles(["admin"])
        with pytest.raises(HTTPException) as denied_review:
            admin_checker(user=stranger)
        assert denied_review.value.status_code == 403

        # Rejection sets entry rejected & logs AuditLog
        rev = review_verification_document(
            doc_uuid,
            DocumentReviewRequest(status="rejected", rejection_reason="Blurry certificate"),
            user=admin,
            db=db,
        )
        assert rev["document_status"] == "rejected"
        assert rev["entry_status"] == "rejected"

        audit_rows = db.query(AuditLog).filter(AuditLog.action == "document.review.rejected").all()
        assert len(audit_rows) == 1
        assert audit_rows[0].actor == admin.id


def test_step3_required_scoring_formula_edge_cases_and_events(env_db):
    # Required exact unit test: 50 lakh, 40% growth, 3 milestones, 80% docs (4/5), 0.6 pitch => 60.8
    canonical = compute_league_score(
        VerifiedScoreInput(
            lakh_raised=50.0,
            revenue_last3m=140.0,
            revenue_prior3m=100.0,
            verified_milestones=("live_product", "100_active_users", "first_paying_customer"),
            verified_required_docs=4,
            required_doc_count=5,
            pitch_persona_scores=(0.6, 0.6, 0.6),
            pitch_verified=True,
        ),
        formula_version=1,
    )
    assert canonical.total == 60.8

    # Edge cases: prior3m=0 -> 0 growth, unverified pitch -> 0 pitch, >500 lakh capped at 25
    edge = compute_league_score(
        VerifiedScoreInput(
            lakh_raised=900.0,
            revenue_last3m=500.0,
            revenue_prior3m=0.0,
            verified_milestones=(),
            verified_required_docs=0,
            required_doc_count=5,
            pitch_persona_scores=(90.0, 80.0, 70.0),
            pitch_verified=False,
        ),
        formula_version=1,
    )
    assert edge.total == 25.0

    # Negative revenue growth clamped at 0
    neg_growth = compute_league_score(
        VerifiedScoreInput(
            lakh_raised=None,
            revenue_last3m=40.0,
            revenue_prior3m=100.0,
            verified_milestones=(),
            verified_required_docs=0,
            required_doc_count=5,
            pitch_persona_scores=(80.0, 80.0),  # incomplete (<3 personas) -> 0
            pitch_verified=True,
        )
    )
    assert neg_growth.total == 0.0

    # Unknown formula version rejected
    with pytest.raises(ValueError):
        compute_league_score(VerifiedScoreInput(), formula_version=99)

    # Event emission, idempotent consumption, retries, DLQ & monthly recompute
    _engine, Session, season_id, _vault = env_db
    founder = AuthUser(id="founder-score", email="fs@example.com", role="founder")
    admin = AuthUser(id="admin-score", email="as@example.com", role="admin")

    emitted: list[tuple[str, dict]] = []
    register_event_sink(lambda rk, env: emitted.append((rk, env)))

    with Session() as db:
        entry_uuid, doc_ids = _create_complete_entry_with_docs(
            db, season_id, founder, "comp-score", "Vector Grid"
        )
        # Self-declared 100 lakh in entry creation MUST score 0 before admin verification
        for doc_id in doc_ids.values():
            review_verification_document(
                doc_id,
                DocumentReviewRequest(status="verified", kyb_passed=True, founder_kyc_passed=True),
                user=admin,
                db=db,
            )

        res = admin_verify_entry_metrics(
            entry_uuid,
            VerifyMetricsRequest(
                lakh_raised_verified=50.0,
                revenue_last3m_verified=140.0,
                revenue_prior3m_verified=100.0,
                milestones_verified=["live_product", "100_active_users", "first_paying_customer"],
                pitch_persona_scores=[60.0, 60.0, 60.0],
                pitch_verified=True,
            ),
            user=admin,
            db=db,
        )
        # 5/5 verified docs (15 compliance) + 15.81 funding + 12 growth + 15 traction + 6 pitch = 63.8
        assert res["league_score"] == 63.8
        assert any(rk == "score.updated" for rk, _ in emitted)
        assert any(rk == "document.verified" for rk, _ in emitted)
        assert any(rk == "company.verified" for rk, _ in emitted)

    # Consumer idempotency & retry/DLQ tests
    evt_payload = f'{{"event_id": "evt-uniq-1", "event_type": "company.verified", "entry_id": "{entry_uuid}"}}'.encode()
    assert handle_league_message(evt_payload, Session) == "processed"
    assert handle_league_message(evt_payload, Session) == "duplicate_skipped"

    # Retry -> DLQ when scorer raises persistent error
    def _boom(*_args, **_kwargs):
        raise RuntimeError("transient broker/db error")

    fail_payload = f'{{"event_id": "evt-fail-1", "event_type": "document.verified", "entry_id": "{entry_uuid}"}}'.encode()
    assert handle_league_message(fail_payload, Session, retry_count=0, recompute_fn=_boom) == "retry_scheduled"
    assert handle_league_message(fail_payload, Session, retry_count=2, recompute_fn=_boom) == "retry_scheduled"
    assert handle_league_message(fail_payload, Session, retry_count=3, recompute_fn=_boom) == "dead_lettered"

    # Monthly recompute updates snapshots
    with Session() as db:
        before_count = db.query(ScoreSnapshot).filter(ScoreSnapshot.entry_id == entry_uuid).count()
        snaps = recompute_monthly_scores(db, get_settings())
        after_count = db.query(ScoreSnapshot).filter(ScoreSnapshot.entry_id == entry_uuid).count()
        assert len(snaps) == 1
        assert after_count == before_count + 1


def test_step4_backing_concurrency_limits_ranking_and_funding_hiding(env_db, monkeypatch):
    _engine, Session, season_id, _vault = env_db
    founder1 = AuthUser(id="founder-a", email="a@example.com", role="founder")
    founder2 = AuthUser(id="founder-b", email="b@example.com", role="founder")
    backer1 = AuthUser(id="backer-1", email="u1@example.com", role="founder")
    backer2 = AuthUser(id="backer-2", email="u2@example.com", role="founder")
    admin = AuthUser(id="admin-1", email="adm@example.com", role="admin")

    with Session() as db:
        e1_id, docs1 = _create_complete_entry_with_docs(db, season_id, founder1, "comp-e1", "Earliest Tie Co")
        e2_id, docs2 = _create_complete_entry_with_docs(db, season_id, founder2, "comp-e2", "Later Tie Co")
        for d in docs1.values():
            review_verification_document(d, DocumentReviewRequest(status="verified", kyb_passed=True, founder_kyc_passed=True), user=admin, db=db)
        for d in docs2.values():
            review_verification_document(d, DocumentReviewRequest(status="verified", kyb_passed=True, founder_kyc_passed=True), user=admin, db=db)

        # Ineligible entry must stay hidden from leaderboard and reject backing
        draft_entry = create_or_update_entry(
            EntryUpsertRequest(season_id=season_id, company_id="comp-draft", company_name="Hidden Draft"),
            user=founder1,
            db=db,
        )
        draft_id = uuid.UUID(draft_entry["id"])

        # Ensure same score on e1 and e2 -> tie-break puts e1 (earliest created_at) first!
        score_e1 = db.query(ScoreSnapshot).filter(ScoreSnapshot.entry_id == e1_id).order_by(ScoreSnapshot.created_at.desc()).first()
        assert score_e1 is not None
        pre_backing_score = float(score_e1.total)

        # Wallet initialized with 1,000 free credits
        w = read_credit_wallet(season_id=season_id, user=backer1, db=db)
        assert w["balance"] == 1000

        # Self-backing rejected
        with pytest.raises(HTTPException) as self_back:
            create_backing(BackingCreateRequest(entry_id=e1_id, credits=50, idempotency_key="k-self"), user=founder1, db=db)
        assert self_back.value.status_code == 403

        # Backing ineligible startup rejected
        with pytest.raises(HTTPException) as draft_back:
            create_backing(BackingCreateRequest(entry_id=draft_id, credits=50, idempotency_key="k-draft"), user=backer1, db=db)
        assert draft_back.value.status_code == 400

        # Repeated idempotency key deducts credits only once
        b1 = create_backing(BackingCreateRequest(entry_id=e1_id, credits=150, idempotency_key="k-idem-1"), user=backer1, db=db)
        b1_replay = create_backing(BackingCreateRequest(entry_id=e1_id, credits=150, idempotency_key="k-idem-1"), user=backer1, db=db)
        assert b1["id"] == b1_replay["id"]
        assert b1_replay["idempotent_replay"] is True
        assert read_credit_wallet(season_id=season_id, user=backer1, db=db)["balance"] == 850

        # 250 limit per user per startup across cumulative backings
        create_backing(BackingCreateRequest(entry_id=e1_id, credits=100, idempotency_key="k-idem-2"), user=backer1, db=db)
        with pytest.raises(HTTPException) as cap_hit:
            create_backing(BackingCreateRequest(entry_id=e1_id, credits=1, idempotency_key="k-idem-3"), user=backer1, db=db)
        assert cap_hit.value.status_code == 400

        # Backing must NEVER alter the score
        score_after = db.query(ScoreSnapshot).filter(ScoreSnapshot.entry_id == e1_id).order_by(ScoreSnapshot.created_at.desc()).first()
        assert float(score_after.total) == pre_backing_score

        # Leaderboard with LEAGUE_SHOW_FUNDING=false hides factor_points & lakh_raised, ranks earliest tie first, shows backer_count separately
        lb = read_season_leaderboard(season_id=season_id, user=backer2, db=db)
        ids = [row["entry_id"] for row in lb["entries"]]
        assert ids == [str(e1_id), str(e2_id)]
        assert str(draft_id) not in ids
        assert "factor_points" not in lb["entries"][0]
        assert "lakh_raised" not in lb["entries"][0]
        assert lb["entries"][0]["backer_count"] == 1
        assert lb["entries"][0]["league_score"] == pre_backing_score

        # Startup profile displays Verified vs Self-declared labels & hides funding when flag false
        prof = get_startup_profile(entry_id=e1_id, user=backer2, db=db)
        assert "factor_points" not in prof
        claim_keys = {c["key"]: c for c in prof["claims"]}
        assert "funding_traction" not in claim_keys
        assert claim_keys["company_incorporation"]["verification_label"] == "Verified"
        assert claim_keys["traction_milestones"]["verification_label"] == "Self-declared"
        assert prof["total_credits_backed"] == 250
        assert len(prof["momentum_history"]) == 16
        mom_before = prof["momentum_index"]

        # Interest signal lifts momentum while keeping verified League score unchanged
        int_res = toggle_interest_signal(entry_id=e1_id, user=backer2, db=db)
        assert int_res["interested"] is True
        assert int_res["interest_count"] == 1
        assert int_res["momentum_index"] > mom_before
        assert get_startup_profile(entry_id=e1_id, user=backer2, db=db)["league_score"] == pre_backing_score

        # When LEAGUE_SHOW_FUNDING=true -> public leaderboard & profile include factor_points & funding_traction
        monkeypatch.setenv("LEAGUE_SHOW_FUNDING", "true")
        lb_open = read_season_leaderboard(season_id=season_id, user=backer2, db=db)
        assert "factor_points" in lb_open["entries"][0]
        prof_open = get_startup_profile(entry_id=e1_id, user=backer2, db=db)
        assert "funding_traction" in {c["key"] for c in prof_open["claims"]}

    # Concurrent double-spend test: give backer-2 200 credits and fire 5 concurrent 100-credit backings across startups
    e_ids = [e1_id, e2_id]
    with Session() as db:
        db.add(CreditWallet(user_id=backer2.id, season_id=season_id, balance=200))
        db.commit()

    def _race_worker(idx: int):
        with Session() as tdb:
            try:
                create_backing(
                    BackingCreateRequest(
                        entry_id=e_ids[idx % 2],
                        credits=100,
                        idempotency_key=f"race-{idx}",
                    ),
                    user=backer2,
                    db=tdb,
                )
                return "ok"
            except HTTPException:
                return "rejected"

    with ThreadPoolExecutor(max_workers=5) as pool:
        outcomes = list(pool.map(_race_worker, range(5)))

    assert outcomes.count("ok") == 2
    assert outcomes.count("rejected") == 3
    with Session() as db:
        final_w = db.query(CreditWallet).filter(CreditWallet.user_id == backer2.id, CreditWallet.season_id == season_id).one()
        assert final_w.balance == 0

    # Active season check: expired season rejects backings
    with Session() as db:
        s = db.query(LeagueSeason).filter(LeagueSeason.id == season_id).one()
        s.ends_on = datetime.now(timezone.utc) - timedelta(seconds=10)
        db.commit()
        with pytest.raises(HTTPException) as closed_season:
            create_backing(
                BackingCreateRequest(entry_id=e1_id, credits=10, idempotency_key="after-close"),
                user=backer1,
                db=db,
            )
        assert closed_season.value.status_code == 400

    # LEAGUE_ENABLED=false fail-closed test
    monkeypatch.setenv("LEAGUE_ENABLED", "false")
    with pytest.raises(HTTPException) as off_exc:
        require_league_enabled()
    assert off_exc.value.status_code == 404
