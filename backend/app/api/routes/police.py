from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import case as sql_case
from sqlalchemy import select

from app.api.deps import DB, require_role, require_staff
from app.core.config import settings
from app.core.security import utcnow
from app.models import (
    Case,
    CaseFlag,
    Evidence,
    StaffUnit,
    StaffUser,
    UnitEscalation,
    UnitResponseTarget,
    WitnessInvite,
)
from app.services.automation import unit_due_at
from app.services.consent import disclose
from app.services.evidence import (
    capture_details,
    forensic_error_map,
    forensic_report,
    possibly_explicit,
    read_staff_derivative,
)
from app.services.evidence_adapters import scan_status, timestamp_status
from app.services.forensics import FORENSIC_TYPES
from app.services.guidance import CLOSURE_REASONS
from app.services.witnesses import reveal_contact, statement_view
from app.services.workflow import add_event

router = APIRouter(prefix="/police", tags=["police pilot"])
Officer = Annotated[StaffUser, Depends(require_role("officer", "supervisor"))]


def pilot_unit(user: StaffUser, db) -> StaffUnit:
    if not settings().police_pilot_enabled or not user.unit_id:
        raise HTTPException(503, "Police pilot is disabled")
    unit = db.get(StaffUnit, user.unit_id)
    if not unit or not unit.pilot_enabled:
        raise HTTPException(503, "Police pilot unit is not configured")
    return unit


@router.get("/status")
def pilot_status(db: DB, user: Annotated[StaffUser, Depends(require_staff)]):
    """Let any staff UI show the pilot as disabled without treating that as an error."""
    enabled = settings().police_pilot_enabled
    unit = db.get(StaffUnit, user.unit_id) if user.unit_id else None
    return {
        "pilot_enabled": enabled,
        "unit_configured": bool(unit and unit.pilot_enabled),
        "available_to_you": bool(
            enabled and unit and unit.pilot_enabled and user.role in ("officer", "supervisor")
        ),
        "note": (
            "Partner pilot only. Disabled unless configured; no live police integration exists."
        ),
    }


@router.get("/queue")
def queue(
    db: DB,
    user: Officer,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
    closed: bool = False,
):
    unit = pilot_unit(user, db)
    severity_rank = sql_case(
        (Case.severity == "Critical", 0),
        (Case.severity == "High", 1),
        (Case.severity == "Medium", 2),
        else_=3,
    )
    rows = db.scalars(
        select(Case)
        .where(
            Case.routed_unit_id == unit.id,
            Case.status == "Closed" if closed else Case.status != "Closed",
        )
        .order_by(*((Case.closed_at.desc(),) if closed else (severity_rank, Case.created_at)))
        .limit(limit)
        .offset(offset)
    ).all()
    targets = {row.severity: row for row in db.scalars(select(UnitResponseTarget))}
    levels: dict[str, int] = {}
    for case_id, level in db.execute(
        select(UnitEscalation.case_id, UnitEscalation.level)
        .join(Case, Case.id == UnitEscalation.case_id)
        .where(
            Case.id.in_([row.id for row in rows]),
            UnitEscalation.clock_started_at == Case.unit_clock_started_at,
        )
    ):
        levels[case_id] = max(level, levels.get(case_id, 0))
    now = utcnow()
    items = []
    for row in rows:
        due = unit_due_at(row, targets.get(row.severity))
        items.append(
            {
                "id": row.id,
                "complaint_id": row.complaint_id,
                "severity": row.severity,
                "status": row.status,
                "assigned_to_you": row.assigned_staff_id == user.id,
                "claim_due_at": due,
                "claim_overdue": bool(due and due <= now),
                "escalation_level": levels.get(row.id, 0) if row.status == "Sent to unit" else 0,
            }
        )
    return {"items": items}


@router.post("/cases/{case_id}/claim")
def claim(case_id: str, db: DB, user: Officer):
    unit = pilot_unit(user, db)
    row = db.get(Case, case_id)
    if (
        not row
        or row.routed_unit_id != unit.id
        or row.status != "Sent to unit"
        or row.assigned_staff_id
    ):
        raise HTTPException(400, "Case cannot be claimed")
    row.assigned_staff_id = user.id
    add_event(db, row, "Claimed", user.role, user.id, "Case claimed by partner pilot officer")
    db.commit()
    return {"status": row.status}


class ActionIn(BaseModel):
    status: str
    reason: str = Field(min_length=5, max_length=400)
    # GD or case number, recorded with "Action taken".
    external_reference: str | None = Field(default=None, max_length=100)
    # Required to close a case; see GET /police/closure-reasons.
    reason_code: str | None = Field(default=None, max_length=40)


@router.post("/cases/{case_id}/action")
def action(case_id: str, payload: ActionIn, db: DB, user: Officer):
    unit = pilot_unit(user, db)
    row = db.get(Case, case_id)
    if not row or row.assigned_staff_id != user.id or row.routed_unit_id != unit.id:
        raise HTTPException(403, "Officer is not assigned")
    allowed = {
        "Claimed": "Investigation started",
        "Investigation started": "Platform request sent",
        "Platform request sent": "Action taken",
        "Action taken": "Closed",
    }
    closing = payload.status == "Closed"
    reason = next((item for item in CLOSURE_REASONS if item["code"] == payload.reason_code), None)
    # A withdrawn or unprovable case can end at any step; the closure is flagged for a check.
    ends_early = closing and row.status in allowed and reason is not None and reason["no_action"]
    if allowed.get(row.status) != payload.status and not ends_early:
        raise HTTPException(400, "Invalid status transition")
    if closing and reason is None:
        raise HTTPException(400, "Choose a reason code to close this case")
    if payload.external_reference:
        row.external_reference = payload.external_reference.strip()
    add_event(db, row, payload.status, user.role, user.id, payload.reason)
    if closing:
        row.closed_at = utcnow()
        row.resolution_code = reason["code"]
        if reason["no_action"]:
            # Lets reviewers and administrators check closures that ended without action.
            db.add(
                CaseFlag(
                    case_id=row.id,
                    staff_id=user.id,
                    kind="closed_without_action",
                    reason=payload.reason,
                )
            )
    db.commit()
    return {"status": row.status}


@router.post("/cases/{case_id}/identity")
def identity(case_id: str, db: DB, user: Officer):
    pilot_unit(user, db)
    row = db.get(Case, case_id)
    if not row:
        raise HTTPException(404, "Case not found")
    try:
        return disclose(db, row, user)
    except ValueError as exc:
        raise HTTPException(403, str(exc))


@router.get("/cases/{case_id}/evidence")
def evidence_list(
    case_id: str,
    db: DB,
    user: Officer,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    pilot_unit(user, db)
    row = db.get(Case, case_id)
    if not row or row.routed_unit_id != user.unit_id or row.assigned_staff_id != user.id:
        raise HTTPException(403, "Officer is not assigned")
    items = db.scalars(
        select(Evidence)
        .where(Evidence.case_id == row.id)
        .order_by(Evidence.local_sealed_at)
        .limit(limit)
        .offset(offset)
    ).all()
    return {
        "items": [
            {
                "id": item.id,
                "filename": item.original_filename,
                "sha256": item.sha256,
                "uploader_role": item.uploader_role,
                "derivative_available": bool(item.derivative_storage_key),
                "forensics_available": item.media_type in FORENSIC_TYPES,
                "timestamp_status": timestamp_status(item),
                "trusted_timestamp_at": item.trusted_timestamp_at,
                "malware_scan_status": scan_status(item),
                "possibly_explicit": possibly_explicit(item),
                "camera": capture_details(item),
            }
            for item in items
        ]
    }


@router.post("/cases/{case_id}/evidence/{evidence_id}/reveal")
def reveal(case_id: str, evidence_id: str, db: DB, user: Officer):
    pilot_unit(user, db)
    row = db.get(Case, case_id)
    if not row or row.routed_unit_id != user.unit_id or row.assigned_staff_id != user.id:
        raise HTTPException(403, "Officer is not assigned")
    item = db.get(Evidence, evidence_id)
    if not item or item.case_id != row.id:
        raise HTTPException(404, "Evidence not found")
    try:
        derivative = read_staff_derivative(db, item, user.id)
    except ValueError as exc:
        raise HTTPException(409, str(exc))
    return Response(
        derivative,
        media_type="image/png",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.get("/cases/{case_id}/witnesses")
def witnesses(case_id: str, db: DB, user: Officer):
    pilot_unit(user, db)
    row = db.get(Case, case_id)
    if not row or row.routed_unit_id != user.unit_id or row.assigned_staff_id != user.id:
        raise HTTPException(403, "Officer is not assigned")
    items = db.scalars(
        select(WitnessInvite)
        .where(WitnessInvite.case_id == row.id, WitnessInvite.status == "submitted")
        .order_by(WitnessInvite.submitted_at)
        .limit(20)
    ).all()
    return {"items": [statement_view(item) for item in items]}


@router.post("/cases/{case_id}/witnesses/{witness_id}/contact")
def witness_contact(case_id: str, witness_id: str, db: DB, user: Officer):
    pilot_unit(user, db)
    row = db.get(Case, case_id)
    if not row or row.routed_unit_id != user.unit_id or row.assigned_staff_id != user.id:
        raise HTTPException(403, "Officer is not assigned")
    witness = db.get(WitnessInvite, witness_id)
    if not witness or witness.case_id != row.id:
        raise HTTPException(404, "Witness not found")
    try:
        contact = reveal_contact(db, witness, user.id)
    except ValueError as exc:
        raise HTTPException(403, str(exc))
    witness.officer_contacted_at = utcnow()
    db.commit()
    return {"contact": contact, "consent": True}


def assigned_evidence(db, user: StaffUser, case_id: str, evidence_id: str) -> Evidence:
    pilot_unit(user, db)
    row = db.get(Case, case_id)
    if not row or row.routed_unit_id != user.unit_id or row.assigned_staff_id != user.id:
        raise HTTPException(403, "Officer is not assigned")
    item = db.get(Evidence, evidence_id)
    if not item or item.case_id != row.id:
        raise HTTPException(404, "Evidence not found")
    return item


@router.get("/cases/{case_id}/evidence/{evidence_id}/forensics")
def evidence_forensics(case_id: str, evidence_id: str, db: DB, user: Officer):
    """Signs of manipulation with reasons. No pixels are returned, and each run is audited."""
    item = assigned_evidence(db, user, case_id, evidence_id)
    try:
        return {"evidence_id": item.id, **forensic_report(db, item, user.id)}
    except ValueError as exc:
        raise HTTPException(409, str(exc))


@router.post("/cases/{case_id}/evidence/{evidence_id}/forensics/error-map")
def evidence_forensics_map(case_id: str, evidence_id: str, db: DB, user: Officer):
    """The error level map shows image content, so it is a deliberate, audited reveal."""
    item = assigned_evidence(db, user, case_id, evidence_id)
    try:
        content = forensic_error_map(db, item, user.id)
    except ValueError as exc:
        raise HTTPException(409, str(exc))
    return Response(
        content,
        media_type="image/png",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )
