"""Read-only verified company projection provided to Funding Vault.

By boundary design, this module only inspects verified entry metadata,
eligibility checks, and verification document types. It never imports,
queries, or exposes CreditWallet, Backing, or payment records.
"""

from typing import Optional
from sqlalchemy.orm import Session

from app.models.league import EligibilityCheck, LeagueEntry, VerificationDocument


def get_verified_company_data(db: Session, company_id: str) -> Optional[dict]:
    """Return verified company readiness data for an eligible company, or None."""
    entry = (
        db.query(LeagueEntry)
        .filter(
            LeagueEntry.company_id == company_id,
            LeagueEntry.status == "eligible",
        )
        .order_by(LeagueEntry.created_at.desc())
        .first()
    )
    if not entry:
        return None

    passed_gates = [
        row.gate
        for row in (
            db.query(EligibilityCheck)
            .filter(
                EligibilityCheck.entry_id == entry.id,
                EligibilityCheck.passed.is_(True),
            )
            .all()
        )
    ]

    verified_docs = [
        {"type": row.type, "reviewed_by": row.reviewed_by}
        for row in (
            db.query(VerificationDocument)
            .filter(
                VerificationDocument.entry_id == entry.id,
                VerificationDocument.status == "verified",
            )
            .all()
        )
    ]

    return {
        "company_id": entry.company_id,
        "season_id": str(entry.season_id),
        "entry_id": str(entry.id),
        "company_name": entry.company_name,
        "status": entry.status,
        "dpiit_recognized": bool(entry.dpiit_recognized),
        "verified_gates": sorted(passed_gates),
        "verified_documents": verified_docs,
    }
