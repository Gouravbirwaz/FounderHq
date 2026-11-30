"""Eligibility gate evaluation for Startup League entries."""

from datetime import datetime, timezone
import uuid
from sqlalchemy.orm import Session

from app.config import Settings
from app.models.league import EligibilityCheck, LeagueEntry, VerificationDocument

REQUIRED_GATES = (
    "incorporated_company",
    "kyb_passed",
    "founder_kyc_passed",
    "declarations_accepted",
    "profile_complete",
)


def evaluate_entry_eligibility(db: Session, entry: LeagueEntry, settings: Settings) -> dict[str, bool]:
    """Compute all 5 gates, persist EligibilityCheck rows, and update entry.status."""
    now = datetime.now(timezone.utc)
    docs = (
        db.query(VerificationDocument)
        .filter(VerificationDocument.entry_id == entry.id)
        .all()
    )

    def _sort_key(doc: VerificationDocument) -> datetime:
        ts = doc.created_at or now
        return ts if ts.tzinfo is not None else ts.replace(tzinfo=timezone.utc)

    latest_by_type: dict[str, VerificationDocument] = {}
    for d in sorted(docs, key=_sort_key):
        latest_by_type[d.type] = d

    verified_types = {
        doc_type for doc_type, doc in latest_by_type.items() if doc.status == "verified"
    }
    has_rejected_doc = any(doc.status == "rejected" for doc in latest_by_type.values())

    inc_doc_verified = "incorporation_certificate" in verified_types
    decl_doc_verified = "signed_declaration" in verified_types

    gate_results: dict[str, bool] = {
        "incorporated_company": bool(
            entry.incorporated and (entry.incorporation_number or "").strip() and inc_doc_verified
        ),
        "kyb_passed": bool(entry.kyb_verified),
        "founder_kyc_passed": bool(entry.founder_kyc_verified),
        "declarations_accepted": bool(entry.declarations_accepted and decl_doc_verified),
        "profile_complete": bool(
            (entry.company_name or "").strip()
            and (entry.sector or "").strip()
            and (entry.founder_name or "").strip()
            and (entry.profile_summary or "").strip()
        ),
    }

    existing_rows = {
        row.gate: row
        for row in db.query(EligibilityCheck).filter(EligibilityCheck.entry_id == entry.id).all()
    }
    for gate_name, passed in gate_results.items():
        if gate_name in existing_rows:
            existing_rows[gate_name].passed = passed
            existing_rows[gate_name].checked_at = now
        else:
            db.add(
                EligibilityCheck(
                    id=uuid.uuid4(),
                    entry_id=entry.id,
                    gate=gate_name,
                    passed=passed,
                    checked_at=now,
                )
            )

    all_required_docs_verified = all(
        req_type in verified_types for req_type in settings.required_document_types
    )
    all_gates_passed = all(gate_results.values())

    if entry.status != "withdrawn":
        if has_rejected_doc:
            entry.status = "rejected"
        elif all_gates_passed and all_required_docs_verified:
            entry.status = "eligible"
        elif entry.status in ("eligible", "rejected"):
            entry.status = "submitted"

    return gate_results
