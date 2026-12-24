from datetime import timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import (
    AbuseCategory,
    AbusePrediction,
    Case,
    CaseEvent,
    CaseMessage,
    CaseNote,
    InfoRequest,
    Notification,
    ReviewDecision,
    StaffUser,
)
from app.services import triage
from app.services.audit import append_audit
from app.services.delivery import notify_victim
from app.services.severity import ORDER
from app.services.training import store_training_sample


def add_event(
    db: Session, case: Case, status: str, role: str, actor_id: str | None, reason: str
) -> None:
    old_status = case.status
    case.status = status
    db.add(
        CaseEvent(
            case_id=case.id,
            actor_id=actor_id,
            actor_role=role,
            old_status=old_status,
            new_status=status,
            reason=reason,
        )
    )
    notify_victim(db, case, "Your case has an update.")
    append_audit(db, "case.status_changed", case.id, actor_id)


def current_type(db: Session, case: Case) -> str | None:
    """The reviewer's latest category, or the reporter's own choice before one is confirmed."""
    confirmed = db.scalar(
        select(AbuseCategory.slug)
        .join(ReviewDecision, ReviewDecision.category_id == AbuseCategory.id)
        .where(ReviewDecision.case_id == case.id)
        .order_by(ReviewDecision.created_at.desc())
        .limit(1)
    )
    return confirmed or case.abuse_type


def review_case(
    db: Session,
    case: Case,
    reviewer: StaffUser,
    severity: str,
    category_slug: str | None,
    reason: str,
) -> ReviewDecision:
    if severity not in ORDER:
        raise ValueError("Unknown severity")
    if not reason.strip():
        raise ValueError("A review reason is required")
    if case.status not in ("Submitted", "Reviewed"):
        raise ValueError("Case is no longer in the review queue")
    category = None
    if category_slug:
        category = db.scalar(
            select(AbuseCategory).where(
                AbuseCategory.slug == category_slug, AbuseCategory.active.is_(True)
            )
        )
        if category is None:
            raise ValueError("Unknown abuse category")
    decision = ReviewDecision(
        case_id=case.id,
        reviewer_id=reviewer.id,
        category_id=category.id if category else None,
        severity=severity,
        reason=reason.strip(),
    )
    db.add(decision)
    pending = db.scalars(
        select(AbusePrediction).where(
            AbusePrediction.case_id == case.id,
            AbusePrediction.review_state == "pending",
        )
    ).all()
    for prediction in pending:
        prediction.review_state = (
            "confirmed"
            if category_slug == prediction.label
            else "corrected"
            if category_slug
            else "dismissed"
        )
        prediction.reviewer_id = reviewer.id
    case.severity = severity
    if case.status == "Submitted":
        add_event(db, case, "Reviewed", reviewer.role, reviewer.id, reason.strip())
    append_audit(db, "case.reviewed", case.id, reviewer.id)
    if category:
        store_training_sample(db, case, category.slug)
    db.commit()
    return decision


def add_note(db: Session, case: Case, staff: StaffUser, body: str) -> CaseNote:
    note = CaseNote(case_id=case.id, staff_id=staff.id, body=body.strip())
    db.add(note)
    append_audit(db, "case.internal_note", case.id, staff.id)
    db.commit()
    return note


def send_message(
    db: Session, case: Case, sender_role: str, sender_id: str | None, body: str
) -> CaseMessage:
    row = CaseMessage(
        case_id=case.id, sender_role=sender_role, sender_id=sender_id, body=body.strip()
    )
    db.add(row)
    if sender_role == "victim":
        db.execute(
            update(InfoRequest)
            .where(InfoRequest.case_id == case.id, InfoRequest.answered_at.is_(None))
            .values(answered_at=utcnow())
        )
        # A message can show that things got worse since the report.
        triage.check_text(db, case, row.body)
        db.add(
            Notification(
                case_id=case.id, recipient_role="reviewer", text="Your case has a new message."
            )
        )
    else:
        notify_victim(db, case, "Your case has a new message.")
    db.flush()
    append_audit(db, "case.message_sent", row.id, sender_id)
    db.commit()
    return row


def reopen(db: Session, case: Case, reason: str) -> None:
    if case.status != "Closed" or not case.closed_at:
        raise ValueError("Case is not closed")
    closed_at = case.closed_at.replace(tzinfo=case.closed_at.tzinfo or utcnow().tzinfo)
    if case.merged_into_case_id:
        raise ValueError("This case was merged into another one and cannot be reopened")
    if utcnow() > closed_at + timedelta(days=30):
        raise ValueError("The 30-day reopening period has ended")
    add_event(db, case, "Submitted", "victim", None, reason.strip())
    case.closed_at = None
    case.resolution_code = None
    # A reopened case is reviewed and routed afresh.
    case.assigned_staff_id = None
    case.routed_unit_id = None
    case.unit_clock_started_at = None
    case.review_clock_started_at = utcnow()
    db.commit()


def raise_severity(db: Session, case: Case, requested: str, reason: str) -> None:
    if requested not in ORDER or ORDER[requested] <= ORDER[case.severity]:
        raise ValueError("Severity can only be raised")
    if case.status == "Closed":
        raise ValueError("Reopen the case before raising severity")
    if not reason.strip():
        raise ValueError("A reason is required")
    previous = case.severity
    case.severity = requested
    db.add(
        CaseEvent(
            case_id=case.id,
            actor_role="victim",
            old_status=case.status,
            new_status=case.status,
            reason=f"Severity raised from {previous} to {requested}: {reason.strip()}",
        )
    )
    db.add(Notification(case_id=case.id, recipient_role="reviewer", text="A case needs review."))
    append_audit(db, "case.severity_raised", case.id)
    db.commit()
