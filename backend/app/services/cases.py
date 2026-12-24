import secrets
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import (
    generate_passphrase,
    hash_secret,
    token_hash,
    utcnow,
    verify_secret,
)
from app.models import Case, CaseAccess, CaseEvent, Vault
from app.services import triage
from app.services.audit import append_audit
from app.services.reporting import report_details
from app.services.severity import initial_severity, serialise_signals


def create_anonymous(
    db: Session,
    title: str,
    description: str,
    targeted_person: bool,
    safety_signals: list[str] | None = None,
    citizen_id: str | None = None,
    *,
    identity_verified: bool = True,
    details: dict | None = None,
    idempotency_key: str | None = None,
) -> tuple[Case, str]:
    """Create a report. `identity_verified` only matters when a citizen account is given."""
    signals = safety_signals or []
    passphrase = generate_passphrase()
    complaint_id = "OBH-" + secrets.token_hex(6).upper()
    case = Case(
        citizen_id=citizen_id,
        complaint_id=complaint_id,
        privacy_level=3 if citizen_id and identity_verified else 1,
        title=title,
        description=description,
        targeted_person=targeted_person,
        safety_signals=serialise_signals(signals),
        severity=initial_severity(db, signals),
        idempotency_hash=token_hash(idempotency_key) if idempotency_key else None,
        **report_details(db, details or {}),
    )
    db.add(case)
    db.flush()
    db.add(CaseAccess(case_id=case.id, passphrase_hash=hash_secret(passphrase)))
    db.add(
        CaseEvent(
            case_id=case.id,
            actor_role="victim",
            old_status=None,
            new_status="Submitted",
            reason="Registered citizen report submitted"
            if citizen_id
            else "Anonymous report submitted",
        )
    )
    append_audit(db, "case.created", case.id, citizen_id)
    triage.check_text(db, case, f"{title}\n{description}")
    db.commit()
    return case, passphrase


def check_passphrase(db: Session, access: CaseAccess | Vault, passphrase: str) -> bool:
    """Five wrong tries lock the case or vault for 15 minutes."""
    if (
        access.locked_until
        and access.locked_until.replace(tzinfo=access.locked_until.tzinfo or utcnow().tzinfo)
        > utcnow()
    ):
        return False
    if not verify_secret(access.passphrase_hash, " ".join(passphrase.strip().split())):
        access.failed_attempts += 1
        if access.failed_attempts >= 5:
            access.locked_until = utcnow() + timedelta(minutes=15)
            access.failed_attempts = 0
        db.commit()
        return False
    access.failed_attempts = 0
    access.locked_until = None
    db.commit()
    return True


def authenticate_case(db: Session, complaint_id: str, passphrase: str) -> Case | None:
    case = db.scalar(select(Case).where(Case.complaint_id == complaint_id))
    if case is None or not check_passphrase(db, db.get(CaseAccess, case.id), passphrase):
        return None
    return case
