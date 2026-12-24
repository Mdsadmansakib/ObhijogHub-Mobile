"""Reviewer tools: information requests, misuse flags, and linked or duplicate cases."""

from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import DB
from app.api.routes.review import Reviewer, get_case
from app.core.security import utcnow
from app.models import Case, CaseFlag, InfoRequest
from app.services.audit import append_audit
from app.services.workflow import add_event, send_message

router = APIRouter(prefix="/review", tags=["review"])
MERGEABLE = ("Submitted", "Reviewed", "Draft ready")


class QuestionIn(BaseModel):
    question: str = Field(min_length=5, max_length=1000)


class FlagIn(BaseModel):
    kind: Literal["not_the_target", "suspected_misuse", "political_speech", "other"]
    reason: str = Field(min_length=10, max_length=500)


class MergeIn(BaseModel):
    primary_complaint_id: str = Field(min_length=5, max_length=32)
    reason: str = Field(min_length=5, max_length=300)


@router.post("/cases/{case_id}/request-info", status_code=201)
def request_info(case_id: str, payload: QuestionIn, db: DB, user: Reviewer):
    """Ask the reporter a question. It also appears in the case chat, where they answer."""
    case = get_case(db, case_id)
    if case.status == "Closed":
        raise HTTPException(400, "The case is closed")
    row = InfoRequest(case_id=case.id, staff_id=user.id, question=payload.question.strip())
    db.add(row)
    append_audit(db, "case.information_requested", case.id, user.id)
    send_message(db, case, user.role, user.id, payload.question)
    return {"id": row.id, "created_at": row.created_at}


@router.get("/cases/{case_id}/info-requests")
def info_requests(case_id: str, db: DB, user: Reviewer):
    case = get_case(db, case_id)
    rows = db.scalars(
        select(InfoRequest)
        .where(InfoRequest.case_id == case.id)
        .order_by(InfoRequest.created_at.desc())
        .limit(50)
    ).all()
    return {
        "items": [
            {
                "id": row.id,
                "question": row.question,
                "created_at": row.created_at,
                "answered_at": row.answered_at,
            }
            for row in rows
        ]
    }


@router.post("/cases/{case_id}/flags", status_code=201)
def add_flag(case_id: str, payload: FlagIn, db: DB, user: Reviewer):
    case = get_case(db, case_id)
    row = CaseFlag(
        case_id=case.id, staff_id=user.id, kind=payload.kind, reason=payload.reason.strip()
    )
    db.add(row)
    append_audit(db, "case.flagged", case.id, user.id)
    db.commit()
    return {"id": row.id, "kind": row.kind}


@router.get("/cases/{case_id}/flags")
def flags(case_id: str, db: DB, user: Reviewer):
    case = get_case(db, case_id)
    rows = db.scalars(
        select(CaseFlag)
        .where(CaseFlag.case_id == case.id)
        .order_by(CaseFlag.created_at.desc())
        .limit(50)
    ).all()
    return {
        "items": [
            {"id": row.id, "kind": row.kind, "reason": row.reason, "at": row.created_at}
            for row in rows
        ]
    }


@router.get("/cases/{case_id}/related")
def related(case_id: str, db: DB, user: Reviewer):
    """Other cases naming the same abuser profile, and duplicates merged into this one."""
    case = get_case(db, case_id)
    matches = Case.merged_into_case_id == case.id
    if case.abuser_profile_key:
        matches = matches | (Case.abuser_profile_key == case.abuser_profile_key)
    rows = db.scalars(
        select(Case).where(Case.id != case.id, matches).order_by(Case.created_at.desc()).limit(50)
    ).all()
    primary = db.get(Case, case.merged_into_case_id) if case.merged_into_case_id else None
    return {
        "merged_into": primary.complaint_id if primary else None,
        "items": [
            {
                "id": row.id,
                "complaint_id": row.complaint_id,
                "title": row.title,
                "severity": row.severity,
                "status": row.status,
                "created_at": row.created_at,
                "merged_here": row.merged_into_case_id == case.id,
            }
            for row in rows
        ],
    }


@router.post("/cases/{case_id}/merge")
def merge(case_id: str, payload: MergeIn, db: DB, user: Reviewer):
    """Close this case as a duplicate. Its evidence and history stay with it, unchanged."""
    case = get_case(db, case_id)
    primary = db.scalar(
        select(Case).where(Case.complaint_id == payload.primary_complaint_id.strip().upper())
    )
    if primary is None:
        raise HTTPException(404, "The main case was not found")
    if primary.id == case.id:
        raise HTTPException(400, "A case cannot be merged into itself")
    if primary.merged_into_case_id or primary.status == "Closed":
        raise HTTPException(400, "The main case is closed or already merged")
    if case.status not in MERGEABLE:
        raise HTTPException(400, "Only cases still under review can be merged")
    case.merged_into_case_id = primary.id
    case.closed_at = utcnow()
    case.resolution_code = "duplicate"
    # The reporter sees this text, so it must not name the other case.
    add_event(db, case, "Closed", user.role, user.id, "Merged with a related case under review")
    db.add(
        CaseFlag(case_id=case.id, staff_id=user.id, kind="duplicate", reason=payload.reason.strip())
    )
    append_audit(db, "case.merged", case.id, user.id)
    db.commit()
    return {"status": case.status, "merged_into": primary.complaint_id}
