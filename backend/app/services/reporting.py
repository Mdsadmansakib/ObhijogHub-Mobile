"""Optional report context, the daily per-device limit, and safe retries."""

import hashlib
import hmac
from datetime import UTC, timedelta
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import _key, generate_passphrase, hash_secret, token_hash, utcnow
from app.models import AbuseCategory, Case, CaseAccess, CaseEvent, Evidence, ReportQuota
from app.services import modules
from app.services.audit import append_audit

DHAKA = ZoneInfo("Asia/Dhaka")
DETAIL_FIELDS = (
    "abuse_type",
    "platform",
    "incident_url",
    "abuser_profile_url",
    "district",
    "reporter_role",
    "institution_name",
)
RETRY_WINDOW = timedelta(hours=1)


class TooManyReports(ValueError):
    """This device has already used today's reports."""


def _keyed(value: str) -> str:
    return hmac.new(_key("phone_hmac_key_base64"), value.encode(), hashlib.sha256).hexdigest()


def profile_key(url: str) -> str:
    """The same key for the common ways of writing one profile's address."""
    parts = urlsplit(url.strip())
    host = (parts.hostname or "").lower()
    for prefix in ("www.", "m.", "mbasic.", "web."):
        host = host.removeprefix(prefix)
    host = {"fb.com": "facebook.com", "twitter.com": "x.com"}.get(host, host)
    path = parts.path.rstrip("/").lower()
    # Facebook profiles without a username are told apart only by ?id=.
    profile_id = parse_qs(parts.query).get("id", [""])[0] if path.endswith("profile.php") else ""
    return _keyed(f"profile:{host}{path}:{profile_id}")


def report_details(db: Session, details: dict) -> dict:
    values = {key: (details.get(key) or "").strip() or None for key in DETAIL_FIELDS}
    if values["abuse_type"] and not db.scalar(
        select(AbuseCategory.id).where(
            AbuseCategory.slug == values["abuse_type"], AbuseCategory.active.is_(True)
        )
    ):
        raise ValueError("Unknown abuse type")
    if values["abuse_type"] in modules.ANTI_CORRUPTION_TYPES and not modules.enabled(
        db, "anti_corruption"
    ):
        raise ValueError("Unknown abuse type")
    values["reporter_role"] = values["reporter_role"] or "self"
    if values["reporter_role"] != "self" and not modules.enabled(db, "guardian"):
        raise ValueError("Guardian and institution reports are switched off")
    if values["abuser_profile_url"]:
        values["abuser_profile_key"] = profile_key(values["abuser_profile_url"])
    return values


def count_report(db: Session, device: str) -> None:
    """Count one report against today's limit. Flushes only; the caller's commit saves both."""
    limit = settings().reports_per_device_per_day
    if limit <= 0:
        return
    day = utcnow().astimezone(DHAKA).date().isoformat()
    key = _keyed(f"quota:{day}:{device}")
    if db.bind and db.bind.dialect.name == "postgresql":
        # Hold the row for this device so parallel requests cannot pass the limit together.
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": key})
    db.execute(delete(ReportQuota).where(ReportQuota.day < day))
    row = db.get(ReportQuota, key)
    if row is None:
        row = ReportQuota(device_key=key, day=day, count=0)
        db.add(row)
    if row.count >= limit:
        db.rollback()
        raise TooManyReports("The daily report limit for this device has been reached")
    row.count += 1
    db.flush()


def replay(db: Session, idempotency_key: str) -> tuple[Case, str] | None:
    """Answer a retried submission with the report it already created.

    Only the passphrase hash is stored, so the original cannot be repeated. The caller holds the
    same unguessable key and evidently never saw the first answer, so a new passphrase replaces
    it, but only shortly after creation and while nothing has happened on the case.
    """
    case = db.scalar(select(Case).where(Case.idempotency_hash == token_hash(idempotency_key)))
    if case is None:
        return None
    created = case.created_at.replace(tzinfo=case.created_at.tzinfo or UTC)
    events = db.scalars(select(CaseEvent.id).where(CaseEvent.case_id == case.id).limit(2)).all()
    has_evidence = db.scalar(select(Evidence.id).where(Evidence.case_id == case.id).limit(1))
    if utcnow() > created + RETRY_WINDOW or len(events) > 1 or has_evidence:
        raise ValueError("This report was already submitted")
    passphrase = generate_passphrase()
    db.get(CaseAccess, case.id).passphrase_hash = hash_secret(passphrase)
    append_audit(db, "case.submission_retried", case.id)
    db.commit()
    return case, passphrase
