"""Partner-unit tools: case detail, chat, reassignment and closure reasons."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import DB, require_role
from app.api.files import pdf_response
from app.api.routes.police import Officer, pilot_unit
from app.models import Case, CaseEvent, CaseMessage, StaffUser
from app.services import guidance
from app.services.audit import append_audit
from app.services.case_pdf import progress_pdf
from app.services.consent import disclose, revoke_for_staff
from app.services.drafts import latest_draft
from app.services.gd_pdf import gd_application
from app.services.report_pack import build_report_pack
from app.services.workflow import current_type, send_message

router = APIRouter(prefix="/police", tags=["police pilot"])
Supervisor = Annotated[StaffUser, Depends(require_role("supervisor"))]


class TextIn(BaseModel):
    body: str = Field(min_length=1, max_length=3000)


class ReassignIn(BaseModel):
    staff_id: str
    reason: str = Field(min_length=5, max_length=300)


class GdIn(BaseModel):
    thana: str = Field(min_length=2, max_length=80)
    district: str = Field(min_length=2, max_length=60)
    include_identity: bool = False
    gd_number: str | None = Field(default=None, max_length=40)
    gd_date: date | None = None


def unit_case(db, user: StaffUser, case_id: str) -> Case:
    unit = pilot_unit(user, db)
    row = db.get(Case, case_id)
    if not row or row.routed_unit_id != unit.id:
        raise HTTPException(404, "Case not found")
    return row


def assigned_case(db, user: StaffUser, case_id: str) -> Case:
    row = unit_case(db, user, case_id)
    if row.assigned_staff_id != user.id:
        raise HTTPException(403, "Officer is not assigned")
    return row


@router.get("/closure-reasons")
def closure_reasons(user: Officer):
    return {"items": guidance.CLOSURE_REASONS}


@router.get("/officers")
def officers(db: DB, user: Supervisor):
    unit = pilot_unit(user, db)
    rows = db.scalars(
        select(StaffUser)
        .where(
            StaffUser.unit_id == unit.id,
            StaffUser.active.is_(True),
            StaffUser.role.in_(["officer", "supervisor"]),
        )
        .order_by(StaffUser.email)
    ).all()
    return {"items": [{"id": row.id, "email": row.email, "role": row.role} for row in rows]}


@router.get("/cases/{case_id}")
def detail(case_id: str, db: DB, user: Officer):
    """Any officer in the unit sees the summary; the account itself needs an assignment."""
    row = unit_case(db, user, case_id)
    summary = {
        "id": row.id,
        "complaint_id": row.complaint_id,
        "severity": row.severity,
        "status": row.status,
        "assigned_to_you": row.assigned_staff_id == user.id,
        "assigned_staff_id": row.assigned_staff_id,
        "can_reassign": user.role == "supervisor"
        and row.assigned_staff_id is not None
        and row.status != "Closed",
        "external_reference": row.external_reference,
        "resolution_code": row.resolution_code,
    }
    if row.assigned_staff_id != user.id:
        return {**summary, "case": None}
    draft = latest_draft(db, row.id)
    history = []
    if row.abuser_profile_key:
        # Only cases already routed to this unit, so nothing leaks from other units or reviewers.
        history = db.scalars(
            select(Case)
            .where(
                Case.abuser_profile_key == row.abuser_profile_key,
                Case.id != row.id,
                Case.routed_unit_id == row.routed_unit_id,
            )
            .order_by(Case.created_at.desc())
            .limit(20)
        ).all()
    events = db.scalars(
        select(CaseEvent).where(CaseEvent.case_id == row.id).order_by(CaseEvent.created_at)
    ).all()
    append_audit(db, "case.officer_viewed", row.id, user.id)
    db.commit()
    return {
        **summary,
        "case": {
            "title": row.title,
            "description": row.description,
            "abuse_type": current_type(db, row),
            "platform": row.platform,
            "incident_url": row.incident_url,
            "abuser_profile_url": row.abuser_profile_url,
            "district": row.district,
            "draft_bn": draft.text_bn if draft and draft.approved_at else None,
            "draft_en": draft.text_en if draft and draft.approved_at else None,
            "events": [
                {"status": item.new_status, "at": item.created_at, "reason": item.reason}
                for item in events
            ],
            "same_profile_cases": [
                {"complaint_id": item.complaint_id, "status": item.status, "severity": item.severity}
                for item in history
            ],
        },
    }


@router.get("/cases/{case_id}/messages")
def messages(case_id: str, db: DB, user: Officer):
    row = assigned_case(db, user, case_id)
    items = db.scalars(
        select(CaseMessage)
        .where(CaseMessage.case_id == row.id)
        .order_by(CaseMessage.created_at.desc())
        .limit(50)
    ).all()
    return {
        "items": [
            {"id": item.id, "sender_role": item.sender_role, "body": item.body, "at": item.created_at}
            for item in items
        ]
    }


@router.post("/cases/{case_id}/messages", status_code=201)
def message(case_id: str, payload: TextIn, db: DB, user: Officer):
    row = assigned_case(db, user, case_id)
    item = send_message(db, row, user.role, user.id, payload.body)
    return {"id": item.id, "at": item.created_at}


@router.post("/cases/{case_id}/reassign")
def reassign(case_id: str, payload: ReassignIn, db: DB, user: Supervisor):
    row = unit_case(db, user, case_id)
    if row.assigned_staff_id is None or row.status == "Closed":
        raise HTTPException(400, "Only a claimed, open case can be reassigned")
    target = db.get(StaffUser, payload.staff_id)
    if (
        not target
        or not target.active
        or target.unit_id != row.routed_unit_id
        or target.role not in ("officer", "supervisor")
    ):
        raise HTTPException(400, "Choose an active officer in this unit")
    if target.id == row.assigned_staff_id:
        raise HTTPException(400, "This officer already has the case")
    # Identity consent names one officer, so it ends with that officer's assignment.
    revoke_for_staff(db, row, row.assigned_staff_id)
    row.assigned_staff_id = target.id
    db.add(
        CaseEvent(
            case_id=row.id,
            actor_id=user.id,
            actor_role=user.role,
            old_status=row.status,
            new_status=row.status,
            reason=f"Reassigned within the unit: {payload.reason.strip()}",
        )
    )
    append_audit(db, "case.reassigned", row.id, user.id)
    db.commit()
    return {"assigned_staff_id": target.id, "status": row.status}


@router.post("/cases/{case_id}/progress-pdf")
def progress_download(case_id: str, db: DB, user: Officer):
    row = assigned_case(db, user, case_id)
    append_audit(db, "case.progress_downloaded", row.id, user.id)
    db.commit()
    return pdf_response(progress_pdf(db, row), f"{row.complaint_id}-progress.pdf")


@router.post("/cases/{case_id}/report-pack")
def report_pack(case_id: str, db: DB, user: Officer):
    """The full evidence pack. Every hash is checked again, and explicit pictures stay covered."""
    row = assigned_case(db, user, case_id)
    append_audit(db, "case.report_pack_downloaded", row.id, user.id)
    try:
        content = build_report_pack(db, row)
    except ValueError as exc:
        raise HTTPException(409, str(exc))
    db.commit()
    return pdf_response(content, f"{row.complaint_id}.pdf")


@router.post("/cases/{case_id}/gd-application")
def gd_document(case_id: str, payload: GdIn, db: DB, user: Officer):
    """A printable GD application. Names appear only with the complainant's active consent."""
    row = assigned_case(db, user, case_id)
    identity = {}
    if payload.include_identity:
        try:
            identity = disclose(db, row, user)
        except ValueError as exc:
            raise HTTPException(403, str(exc))
    content = gd_application(
        row,
        thana=payload.thana,
        district=payload.district,
        identity=identity,
        gd_number=payload.gd_number,
        gd_date=payload.gd_date,
    )
    append_audit(db, "case.gd_application_downloaded", row.id, user.id)
    db.commit()
    return pdf_response(content, f"{row.complaint_id}-GD.pdf")
