from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    decrypt_identity,
    encrypt_identity,
    expiry,
    hash_secret,
    token,
    token_hash,
    totp_secret,
    utcnow,
    verify_secret,
    verify_totp,
)
from app.models import StaffSession, StaffUser
from app.services.audit import append_audit


def create_staff(
    db: Session,
    email: str,
    password: str,
    role: str,
    actor_id: str | None = None,
    unit_id: str | None = None,
) -> tuple[StaffUser, str]:
    secret = totp_secret()
    user = StaffUser(
        email=email.lower().strip(),
        password_hash=hash_secret(password),
        totp_secret_encrypted=encrypt_identity(secret),
        role=role,
        unit_id=unit_id,
    )
    db.add(user)
    db.flush()
    append_audit(db, "staff.created", user.id, actor_id)
    db.commit()
    return user, secret


def session_minutes() -> int:
    return settings().staff_session_hours * 60


def login(db: Session, email: str, password: str, code: str) -> tuple[str, StaffUser] | None:
    user = db.scalar(select(StaffUser).where(StaffUser.email == email.lower().strip()))
    if not user or not user.active or not verify_secret(user.password_hash, password):
        return None
    if not verify_totp(decrypt_identity(user.totp_secret_encrypted), code):
        return None
    raw = token()
    db.add(StaffSession(staff_id=user.id, token_hash=token_hash(raw), expires_at=expiry(session_minutes())))
    append_audit(db, "staff.login", user.id, user.id)
    db.commit()
    return raw, user


def end_sessions(db: Session, user: StaffUser) -> None:
    """Sign this person out everywhere. The caller commits."""
    db.execute(
        update(StaffSession)
        .where(StaffSession.staff_id == user.id, StaffSession.revoked_at.is_(None))
        .values(revoked_at=utcnow())
    )


def change_password(db: Session, user: StaffUser, current: str, code: str, new: str) -> bool:
    if not verify_secret(user.password_hash, current) or not verify_totp(
        decrypt_identity(user.totp_secret_encrypted), code
    ):
        return False
    user.password_hash = hash_secret(new)
    end_sessions(db, user)
    append_audit(db, "staff.password_changed", user.id, user.id)
    db.commit()
    return True


def session_user(db: Session, bearer: str) -> StaffUser | None:
    row = db.scalar(select(StaffSession).where(StaffSession.token_hash == token_hash(bearer)))
    if (
        not row
        or row.revoked_at
        or row.expires_at.replace(tzinfo=row.expires_at.tzinfo or utcnow().tzinfo) <= utcnow()
    ):
        return None
    if not row.staff.active:
        return None
    return row.staff


def logout(db: Session, bearer: str) -> None:
    row = db.scalar(select(StaffSession).where(StaffSession.token_hash == token_hash(bearer)))
    if row and not row.revoked_at:
        row.revoked_at = utcnow()
        append_audit(db, "staff.logout", row.staff_id, row.staff_id)
        db.commit()
