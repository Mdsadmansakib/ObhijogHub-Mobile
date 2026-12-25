from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import Field
from sqlalchemy import select, update

from app.api.deps import DB, ReportSubmission, require_case
from app.api.files import pdf_response
from app.core.config import settings
from app.core.security import encrypt_identity, utcnow
from app.models import CaseEvent, CaseMessage, ConsentRecord, Identity, Notification
from app.schemas import (
    CaseCreate,
    CaseCreated,
    CaseCredentials,
    CaseOut,
    ConsentGrant,
    ConsentRevoke,
    EventOut,
    IdentityUpgrade,
    OTPStart,
    OTPVerify,
)
from app.services.case_pdf import access_card, draft_pdf, progress_pdf
from app.services.citizens import normalize_email
from app.services.consent import grant, revoke
from app.services.delivery import DeliveryFailed, email_configured, sms_configured
from app.services.drafts import approve_draft, latest_draft, tell_staff
from app.services.enforcement import appeal_status, submit_appeal
from app.services.identity import (
    begin_contact,
    begin_otp,
    codes_shown_in_app,
    finish_contact,
    upgrade,
    verify_otp,
)
from app.services.report_pack import build_report_pack
from app.services.workflow import raise_severity, reopen, send_message

router = APIRouter(prefix="/cases", tags=["cases"])


class CaseText(CaseCredentials):
    body: str = Field(min_length=1, max_length=3000)


class NotificationsRead(CaseCredentials):
    notification_ids: list[str] | None = Field(default=None, max_length=100)


class FalseReportAppealIn(CaseCredentials):
    statement: str = Field(min_length=50, max_length=3000)


class ReopenRequest(CaseCredentials):
    reason: str = Field(min_length=5, max_length=500)


class SeverityRaise(CaseCredentials):
    severity: str
    reason: str = Field(min_length=5, max_length=500)


class EmailStart(CaseCredentials):
    email: str = Field(min_length=3, max_length=320)


class EmailVerify(CaseCredentials):
    challenge_id: str = Field(max_length=36)
    code: str = Field(pattern=r"^[0-9]{6}$")


class UpdateChoices(CaseCredentials):
    sms: bool
    email: bool


class ReportPackIn(CaseCredentials):
    # The reporter's own choice to show pictures that may be private.
    uncover_pictures: bool = False


class DraftApprove(CaseCredentials):
    text_bn: str = Field(min_length=20, max_length=10000)
    text_en: str = Field(min_length=20, max_length=10000)


@router.post("/anonymous", response_model=CaseCreated, status_code=201)
def anonymous(payload: CaseCreate, submission: Annotated[ReportSubmission, Depends()]):
    if settings().require_citizen_login:
        raise HTTPException(
            403, "Sign in and complete identity verification before creating a report"
        )
    return submission.create(payload)


@router.post("/track", response_model=CaseOut)
def track(payload: CaseCredentials, db: DB):
    case = require_case(db, payload)
    events = db.scalars(
        select(CaseEvent).where(CaseEvent.case_id == case.id).order_by(CaseEvent.created_at)
    ).all()
    return CaseOut(
        complaint_id=case.complaint_id,
        title=case.title,
        description=case.description,
        status=case.status,
        severity=case.severity,
        privacy_level=case.privacy_level,
        created_at=case.created_at,
        assigned_officer_id=case.assigned_staff_id,
        abuse_type=case.abuse_type,
        platform=case.platform,
        incident_url=case.incident_url,
        abuser_profile_url=case.abuser_profile_url,
        district=case.district,
        closed_at=case.closed_at,
        reporter_role=case.reporter_role,
        institution_name=case.institution_name,
        events=[EventOut(status=e.new_status, at=e.created_at, reason=e.reason) for e in events],
    )


@router.post("/identity/otp/start")
def otp_start(payload: OTPStart, db: DB):
    case = require_case(db, payload)
    try:
        challenge, code = begin_otp(db, case, payload.phone)
    except DeliveryFailed as exc:
        raise HTTPException(503, str(exc))
    except RuntimeError:
        raise HTTPException(503, "OTP provider is not configured")
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {
        "challenge_id": challenge.id,
        "expires_in_seconds": 600,
        "development_code": code,
        "mode": "development mock; no SMS sent" if code else "sent by SMS",
    }


@router.post("/identity/otp/verify")
def otp_verify(payload: OTPVerify, db: DB):
    case = require_case(db, payload)
    if not verify_otp(db, case, payload.challenge_id, payload.code):
        raise HTTPException(400, "Invalid or expired challenge")
    return {"verified": True}


@router.post("/identity/upgrade")
def identity_upgrade(payload: IdentityUpgrade, db: DB):
    case = require_case(db, payload)
    try:
        upgraded = upgrade(
            db, case, payload.challenge_id, payload.level, payload.name, payload.representative
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    item = latest_draft(db, case.id)
    if case.status == "Draft ready" and item and item.approved_at:
        tell_staff(db, case, "A case is ready to send.")
        db.commit()
    return {"complaint_id": upgraded.complaint_id, "privacy_level": upgraded.privacy_level}


def _identity(db, payload: CaseCredentials) -> Identity:
    case = require_case(db, payload)
    row = db.scalar(select(Identity).where(Identity.case_id == case.id))
    if row is None:
        raise HTTPException(400, "Verify a phone number on this case first")
    return row


def _update_choices(row: Identity | None) -> dict:
    codes = codes_shown_in_app()
    return {
        "allowed": row is not None,
        "sms": bool(row and row.notify_sms),
        "email": bool(row and row.notify_email),
        "email_verified": bool(row and row.email_encrypted),
        "sms_available": sms_configured() or codes,
        "email_available": email_configured() or codes,
    }


@router.post("/updates")
def update_choices(payload: CaseCredentials, db: DB):
    """Whether case updates also go out by SMS or email. Only levels 2 and 3 can turn them on."""
    case = require_case(db, payload)
    return _update_choices(db.scalar(select(Identity).where(Identity.case_id == case.id)))


@router.post("/updates/save")
def save_update_choices(payload: UpdateChoices, db: DB):
    row = _identity(db, payload)
    if payload.email and not row.email_encrypted:
        raise HTTPException(400, "Verify an email address first")
    row.notify_sms = payload.sms
    row.notify_email = payload.email
    db.commit()
    return _update_choices(row)


@router.post("/updates/email/start")
def email_start(payload: EmailStart, db: DB):
    row = _identity(db, payload)
    try:
        challenge, code = begin_contact(db, row.case_id, "email", normalize_email(payload.email))
    except DeliveryFailed as exc:
        raise HTTPException(503, str(exc))
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {"challenge_id": challenge.id, "expires_in_seconds": 600, "development_code": code}


@router.post("/updates/email/verify")
def email_verify(payload: EmailVerify, db: DB):
    row = _identity(db, payload)
    try:
        address = finish_contact(db, row.case_id, payload.challenge_id, payload.code)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    row.email_encrypted = encrypt_identity(address)
    row.notify_email = True
    db.commit()
    return _update_choices(row)


@router.post("/messages", status_code=201)
def victim_message(payload: CaseText, db: DB):
    case = require_case(db, payload)
    item = send_message(db, case, "victim", None, payload.body)
    return {"id": item.id, "at": item.created_at}


@router.post("/messages/list")
def victim_messages(
    payload: CaseCredentials,
    db: DB,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    case = require_case(db, payload)
    items = db.scalars(
        select(CaseMessage)
        .where(CaseMessage.case_id == case.id)
        .order_by(CaseMessage.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return {
        "items": [
            {
                "id": item.id,
                "sender_role": item.sender_role,
                "body": item.body,
                "at": item.created_at,
            }
            for item in items
        ]
    }


@router.post("/notifications")
def victim_notifications(
    payload: CaseCredentials,
    db: DB,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    case = require_case(db, payload)
    items = db.scalars(
        select(Notification)
        .where(Notification.case_id == case.id, Notification.recipient_role == "victim")
        .order_by(Notification.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return {
        "items": [
            {
                "id": item.id,
                "text": item.text,
                "at": item.created_at,
                "read": item.read_at is not None,
            }
            for item in items
        ]
    }


@router.post("/notifications/read")
def mark_notifications_read(payload: NotificationsRead, db: DB):
    """Mark the victim's notifications read; repeating the call changes nothing further."""
    case = require_case(db, payload)
    query = update(Notification).where(
        Notification.case_id == case.id,
        Notification.recipient_role == "victim",
        Notification.read_at.is_(None),
    )
    if payload.notification_ids is not None:
        query = query.where(Notification.id.in_(payload.notification_ids))
    result = db.execute(query.values(read_at=utcnow()))
    db.commit()
    return {"marked_read": result.rowcount or 0}


@router.post("/false-report/appeal", status_code=201)
def false_report_appeal(payload: FalseReportAppealIn, db: DB):
    """Case credentials, not a citizen session, so a suspended account can still appeal."""
    case = require_case(db, payload)
    try:
        appeal = submit_appeal(db, case, payload.statement)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {"appeal_id": appeal.id, "status": appeal.status}


@router.post("/false-report/status")
def false_report_status(payload: CaseCredentials, db: DB):
    return appeal_status(db, require_case(db, payload))


@router.post("/reopen")
def reopen_case(payload: ReopenRequest, db: DB):
    case = require_case(db, payload)
    try:
        reopen(db, case, payload.reason)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {"status": case.status}


@router.post("/severity/raise")
def victim_raise_severity(payload: SeverityRaise, db: DB):
    case = require_case(db, payload)
    try:
        raise_severity(db, case, payload.severity, payload.reason)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {"severity": case.severity}


@router.post("/draft")
def get_draft(payload: CaseCredentials, db: DB):
    case = require_case(db, payload)
    item = latest_draft(db, case.id)
    if item is None:
        raise HTTPException(404, "No draft is ready")
    return {
        "version": item.version,
        "text_bn": item.text_bn,
        "text_en": item.text_en,
        "approved": item.approved_at is not None,
        "disclaimer": "Possible offences only; this is not legal advice.",
    }


@router.post("/draft/approve")
def approve(payload: DraftApprove, db: DB):
    case = require_case(db, payload)
    try:
        item = approve_draft(db, case, payload.text_bn, payload.text_en)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {"version": item.version, "approved_at": item.approved_at}


@router.post("/consent/grant")
def grant_consent(payload: ConsentGrant, db: DB):
    case = require_case(db, payload)
    try:
        item = grant(db, case, payload.recipient_staff_id, payload.purpose, payload.fields)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {
        "consent_id": item.id,
        "version": item.version,
        "fields": item.fields,
        "recipient_staff_id": item.recipient_staff_id,
        "purpose": item.purpose,
    }


@router.post("/consent/revoke")
def revoke_consent(payload: ConsentRevoke, db: DB):
    case = require_case(db, payload)
    try:
        revoke(db, case, payload.consent_id)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {"revoked": True}


@router.post("/consent/list")
def list_consents(payload: CaseCredentials, db: DB):
    case = require_case(db, payload)
    items = db.scalars(
        select(ConsentRecord)
        .where(ConsentRecord.case_id == case.id)
        .order_by(ConsentRecord.version.desc())
        .limit(50)
    ).all()
    return {
        "items": [
            {
                "id": item.id,
                "version": item.version,
                "recipient_staff_id": item.recipient_staff_id,
                "purpose": item.purpose,
                "fields": item.fields,
                "granted_at": item.granted_at,
                "revoked": item.revoked_at is not None,
            }
            for item in items
        ]
    }


@router.post("/report-pack")
def report_pack(payload: ReportPackIn, db: DB):
    case = require_case(db, payload)
    try:
        pdf = build_report_pack(db, case, uncover_pictures=payload.uncover_pictures)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return pdf_response(pdf, f"{case.complaint_id}.pdf")


@router.post("/access-card")
def access_card_pdf(payload: CaseCredentials, db: DB):
    """The case ID and passphrase to keep. The phone sends them; the server does not store them."""
    case = require_case(db, payload)
    passphrase = " ".join(payload.passphrase.split())
    content = access_card("Case ID / কেস আইডি", case.complaint_id, passphrase)
    return pdf_response(content, f"{case.complaint_id}-sign-in.pdf")


@router.post("/progress-pdf")
def case_progress(payload: CaseCredentials, db: DB):
    case = require_case(db, payload)
    return pdf_response(progress_pdf(db, case), f"{case.complaint_id}-progress.pdf")


@router.post("/draft/pdf")
def case_draft_pdf(payload: CaseCredentials, db: DB):
    case = require_case(db, payload)
    item = latest_draft(db, case.id)
    if item is None:
        raise HTTPException(404, "No draft is ready")
    return pdf_response(draft_pdf(case, item), f"{case.complaint_id}-draft.pdf")
