"""Phone and email verification codes, and the case's identity level."""

import re
import secrets
from datetime import timedelta
from typing import Literal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    decrypt_identity,
    encrypt_identity,
    hash_secret,
    phone_lookup,
    utcnow,
    verify_secret,
)
from app.models import Case, ContactChallenge, Identity, OTPChallenge
from app.services.audit import append_audit
from app.services.delivery import (
    DeliveryFailed,
    email_configured,
    send_email,
    send_sms,
    sms_configured,
)


def normalize_phone(value: str) -> str:
    digits = re.sub(r"[\s-]", "", value)
    if re.fullmatch(r"01[3-9]\d{8}", digits):
        return "+88" + digits
    if re.fullmatch(r"\+8801[3-9]\d{8}", digits):
        return digits
    raise ValueError("Enter a valid Bangladesh mobile number")


CODE_MINUTES = 10
MAX_CODES = 3  # In any ten minutes.
MAX_ATTEMPTS = 3


def codes_shown_in_app() -> bool:
    """Development only, and only while no SMS gateway or email server is configured."""
    return settings().dev_otp_enabled and settings().app_env == "development"


def _new_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def _code_text(code: str) -> str:
    return f"আপনার কোড {code}। কাউকে জানাবেন না। / Your code is {code}. Do not share it."


def begin_otp(db: Session, case: Case, phone: str) -> tuple[OTPChallenge, str | None]:
    """Send a code by SMS. In development without a gateway, return it to show in the app."""
    if not sms_configured() and not codes_shown_in_app():
        raise RuntimeError("OTP provider is not configured")
    normalized = normalize_phone(phone)
    lookup = phone_lookup(normalized)
    recent = db.scalars(
        select(OTPChallenge).where(
            OTPChallenge.case_id == case.id,
            OTPChallenge.expires_at > utcnow(),
        )
    ).all()
    if len(recent) >= MAX_CODES:
        raise ValueError("Too many OTP requests; try again later")
    code = _new_code()
    row = OTPChallenge(
        case_id=case.id,
        phone_hmac=lookup,
        phone_encrypted=encrypt_identity(normalized),
        code_hash=hash_secret(code),
        expires_at=utcnow() + timedelta(minutes=CODE_MINUTES),
    )
    db.add(row)
    db.flush()
    append_audit(db, "otp.started", case.id)
    # Saved before sending, so a gateway that fails after sending still counts towards the limit.
    db.commit()
    if sms_configured():
        send_sms(normalized, _code_text(code))
        return row, None
    return row, code


def verify_otp(db: Session, case: Case, challenge_id: str, code: str) -> bool:
    row = db.get(OTPChallenge, challenge_id)
    if not row or row.case_id != case.id or row.consumed_at or row.verified_at:
        return False
    if row.expires_at.replace(tzinfo=row.expires_at.tzinfo or utcnow().tzinfo) <= utcnow():
        return False
    if row.attempts >= MAX_ATTEMPTS:
        return False
    row.attempts += 1
    if not verify_secret(row.code_hash, code):
        db.commit()
        return False
    row.verified_at = utcnow()
    append_audit(db, "otp.verified", case.id)
    db.commit()
    return True


def upgrade(
    db: Session,
    case: Case,
    challenge_id: str,
    level: int,
    name: str | None,
    representative: str | None,
) -> Case:
    row = db.get(OTPChallenge, challenge_id)
    if not row or row.case_id != case.id or not row.verified_at or row.consumed_at:
        raise ValueError("A verified OTP challenge is required")
    if level not in (2, 3) or (level == 3 and not name):
        raise ValueError("Level 3 requires a name")
    if level < case.privacy_level:
        raise ValueError("Privacy level cannot be lowered")
    identity = db.scalar(select(Identity).where(Identity.case_id == case.id))
    if identity is None:
        identity = Identity(
            case_id=case.id, phone_hmac=row.phone_hmac, phone_encrypted=row.phone_encrypted
        )
        db.add(identity)
    else:
        identity.phone_hmac = row.phone_hmac
        identity.phone_encrypted = row.phone_encrypted
    identity.name_encrypted = encrypt_identity(name) if name else identity.name_encrypted
    identity.representative_encrypted = encrypt_identity(representative) if representative else None
    case.privacy_level = level
    row.consumed_at = utcnow()
    append_audit(db, "case.identity_upgraded", case.id)
    db.commit()
    return case


def begin_contact(
    db: Session, owner_id: str, channel: Literal["email", "sms"], address: str
) -> tuple[ContactChallenge, str | None]:
    """Send a code to an email address (for a case) or a phone (for an account)."""
    configured = email_configured() if channel == "email" else sms_configured()
    if not configured and not codes_shown_in_app():
        raise DeliveryFailed("Sending codes is not configured")
    recent = db.scalars(
        select(ContactChallenge.id).where(
            ContactChallenge.owner_id == owner_id, ContactChallenge.expires_at > utcnow()
        )
    ).all()
    if len(recent) >= MAX_CODES:
        raise ValueError("Too many codes were requested; try again later")
    code = _new_code()
    row = ContactChallenge(
        owner_id=owner_id,
        address_encrypted=encrypt_identity(address),
        code_hash=hash_secret(code),
        expires_at=utcnow() + timedelta(minutes=CODE_MINUTES),
    )
    db.add(row)
    append_audit(db, f"contact.{channel}_code_started", owner_id)
    db.commit()
    if not configured:
        return row, code
    if channel == "email":
        send_email(address, "কোড / Code", _code_text(code))
    else:
        send_sms(address, _code_text(code))
    return row, None


def finish_contact(db: Session, owner_id: str, challenge_id: str, code: str) -> str:
    """The address that was proven. The caller saves it and commits."""
    row = db.get(ContactChallenge, challenge_id, with_for_update=True)
    wrong = ValueError("Invalid or expired code")
    if not row or row.owner_id != owner_id or row.consumed_at or row.attempts >= MAX_ATTEMPTS:
        raise wrong
    if row.expires_at.replace(tzinfo=row.expires_at.tzinfo or utcnow().tzinfo) <= utcnow():
        raise wrong
    row.attempts += 1
    if not verify_secret(row.code_hash, code):
        db.commit()
        raise wrong
    row.consumed_at = utcnow()
    return decrypt_identity(row.address_encrypted)
