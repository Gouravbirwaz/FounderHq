from datetime import datetime, timezone
import uuid
from sqlalchemy.orm import Session

from app.models.league import AuditLog


def record_audit_log(db: Session, actor: str, action: str, target: str) -> AuditLog:
    row = AuditLog(
        id=uuid.uuid4(),
        actor=str(actor),
        action=action,
        target=target,
        at=datetime.now(timezone.utc),
    )
    db.add(row)
    return row
