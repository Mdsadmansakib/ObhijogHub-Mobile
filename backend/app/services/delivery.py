"""SMS and email: verification codes, and case updates that never say what they are about.

SMS works with any gateway that has an HTTP API. Nothing is sent until one is configured.
"""

import json
import logging
import smtplib
from datetime import timedelta
from email.message import EmailMessage
from urllib.parse import parse_qsl

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import decrypt_identity, utcnow
from app.models import Case, Identity, Notification, OutboundMessage

logger = logging.getLogger(__name__)
TIMEOUT_SECONDS = 15
MAX_ATTEMPTS = 5
BATCH = 50
# Shown on a lock screen that somebody else may see, so it names neither the app nor the case.
UPDATE_SMS = "আপনার একটি নতুন আপডেট আছে। অ্যাপ খুলে দেখুন। / You have a new update. Open the app."
UPDATE_SUBJECT = "নতুন আপডেট / New update"


class DeliveryFailed(RuntimeError):
    """The provider is not configured, could not be reached, or refused the message."""


def sms_configured() -> bool:
    return bool(settings().sms_url and settings().sms_body)


def email_configured() -> bool:
    return bool(settings().smtp_host and settings().smtp_from)


def _fill(value, phone: str, text: str):
    """Put the phone and text into an already parsed body, so they can never break out of it."""
    if isinstance(value, str):
        return text if value == "{text}" else value.replace("{phone}", phone).replace("{text}", text)
    if isinstance(value, dict):
        return {key: _fill(item, phone, text) for key, item in value.items()}
    if isinstance(value, list):
        return [_fill(item, phone, text) for item in value]
    return value


def send_sms(phone: str, text: str) -> None:
    config = settings()
    if not sms_configured():
        raise DeliveryFailed("SMS is not configured")
    phone = phone.lstrip("+")
    try:
        if config.sms_body.lstrip().startswith("{"):
            body = {"json": _fill(json.loads(config.sms_body), phone, text)}
        else:
            body = {"data": _fill(dict(parse_qsl(config.sms_body)), phone, text)}
        headers = json.loads(config.sms_headers) if config.sms_headers else {}
        response = httpx.post(config.sms_url, headers=headers, timeout=TIMEOUT_SECONDS, **body)
        response.raise_for_status()
    except (httpx.HTTPError, ValueError) as exc:
        # The URL or body may hold the gateway's key, so neither is logged or repeated.
        raise DeliveryFailed("The SMS gateway did not accept the message") from exc


def send_email(address: str, subject: str, text: str) -> None:
    config = settings()
    if not email_configured():
        raise DeliveryFailed("Email is not configured")
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = config.smtp_from, address, subject
    message.set_content(text)
    try:
        client = smtplib.SMTP_SSL if config.smtp_port == 465 else smtplib.SMTP
        with client(config.smtp_host, config.smtp_port, timeout=TIMEOUT_SECONDS) as server:
            if config.smtp_port != 465:
                server.starttls()
            if config.smtp_user:
                server.login(config.smtp_user, config.smtp_password)
            server.send_message(message)
    except (OSError, smtplib.SMTPException) as exc:
        raise DeliveryFailed("The email server did not accept the message") from exc


def notify_victim(db: Session, case: Case, text: str) -> None:
    """Add an in-app notification, and queue an SMS or email if the person asked for them.

    One waiting message per channel is enough: it only says that something is new.
    The caller commits."""
    db.add(Notification(case_id=case.id, recipient_role="victim", text=text))
    identity = db.scalar(select(Identity).where(Identity.case_id == case.id))
    if identity is None:
        return
    channels = [
        name
        for name, wanted in (
            ("sms", identity.notify_sms),
            ("email", identity.notify_email and identity.email_encrypted),
        )
        if wanted
    ]
    waiting = set(
        db.scalars(
            select(OutboundMessage.channel).where(
                OutboundMessage.case_id == case.id,
                OutboundMessage.sent_at.is_(None),
                OutboundMessage.attempts == 0,
            )
        )
    )
    for channel in channels:
        if channel not in waiting:
            db.add(OutboundMessage(case_id=case.id, channel=channel))


def send_waiting(db: Session) -> dict:
    """Send queued updates. Old ones are dropped: a late "something is new" is only noise."""
    query = (
        select(OutboundMessage)
        .where(
            OutboundMessage.sent_at.is_(None),
            OutboundMessage.attempts < MAX_ATTEMPTS,
            OutboundMessage.created_at > utcnow() - timedelta(days=2),
        )
        .order_by(OutboundMessage.created_at)
        .limit(BATCH)
        .with_for_update(skip_locked=True)
    )
    sent = failed = 0
    for row in db.scalars(query).all():
        identity = db.scalar(select(Identity).where(Identity.case_id == row.case_id))
        wanted = identity and (identity.notify_sms if row.channel == "sms" else identity.notify_email)
        if not wanted:
            row.attempts = MAX_ATTEMPTS
            continue
        row.attempts += 1
        try:
            if row.channel == "sms":
                send_sms(decrypt_identity(identity.phone_encrypted), UPDATE_SMS)
            else:
                send_email(decrypt_identity(identity.email_encrypted), UPDATE_SUBJECT, UPDATE_SMS)
        except DeliveryFailed as exc:
            failed += 1
            logger.warning("A case update by %s was not sent: %s", row.channel, exc)
            continue
        row.sent_at = utcnow()
        sent += 1
    db.commit()
    return {"sent": sent, "failed": failed}
