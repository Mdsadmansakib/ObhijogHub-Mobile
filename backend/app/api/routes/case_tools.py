"""Case-passphrase endpoints that work without a citizen account."""

import json

from fastapi import APIRouter, HTTPException
from pydantic import Field
from sqlalchemy import select

from app.api.deps import DB, require_case
from app.models import Case, InfoRequest, SupportEntry, WitnessInvite
from app.schemas import CaseCredentials
from app.services import guidance
from app.services.training import set_training_consent
from app.services.triage import all_signals
from app.services.witnesses import cancel_invite, invite, status_view
from app.services.workflow import current_type

router = APIRouter(prefix="/cases", tags=["cases"])


class WitnessInviteIn(CaseCredentials):
    label: str = Field(default="", max_length=200)
    relationship: str = Field(default="", max_length=200)


class TrainingConsentIn(CaseCredentials):
    granted: bool


@router.post("/next-steps")
def next_steps(payload: CaseCredentials, db: DB):
    """Where to go next, with a safety plan for Critical cases and anything staff asked for."""
    case = require_case(db, payload)
    signals = all_signals(case)
    abuse_type = current_type(db, case)
    codes = guidance.recommended_codes(abuse_type, case.severity, signals)
    entries = {
        row.code: row
        for row in db.scalars(
            select(SupportEntry).where(
                SupportEntry.code.in_(codes), SupportEntry.active.is_(True)
            )
        )
    }
    questions = db.scalars(
        select(InfoRequest)
        .where(InfoRequest.case_id == case.id, InfoRequest.answered_at.is_(None))
        .order_by(InfoRequest.created_at)
    ).all()
    critical = case.severity == "Critical"
    merged = db.get(Case, case.merged_into_case_id) if case.merged_into_case_id else None
    return {
        "critical": critical,
        "raised_automatically": bool(json.loads(case.ai_signals or "[]")),
        "self_harm_support": guidance.SELF_HARM_SUPPORT if "self_harm" in signals else None,
        "safety_plan": guidance.SAFETY_PLAN if critical else [],
        "channels": [
            {
                "code": row.code,
                "name_en": row.name_en,
                "name_bn": row.name_bn,
                "phone": row.phone,
                "url": row.url,
            }
            for row in (entries[code] for code in codes if code in entries)
        ],
        "platform_guide": next(
            (item for item in guidance.PLATFORM_GUIDES if item["code"] == case.platform), None
        ),
        "tip": guidance.RIGHTS_TIPS.get(abuse_type or ""),
        "questions": [
            {"id": row.id, "question": row.question, "at": row.created_at} for row in questions
        ],
        "training_consent": case.training_consent_at is not None,
        "merged": merged is not None,
        "disclaimer": guidance.DISCLAIMER,
    }


@router.post("/training-consent")
def training_consent(payload: TrainingConsentIn, db: DB):
    case = require_case(db, payload)
    set_training_consent(db, case, payload.granted)
    return {"training_consent": case.training_consent_at is not None}


@router.post("/witnesses", status_code=201)
def invite_witness(payload: WitnessInviteIn, db: DB):
    case = require_case(db, payload)
    try:
        row, raw = invite(db, case, None, payload.label, payload.relationship)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {
        "id": row.id,
        "witness_token": raw,
        "expires_at": row.expires_at,
        "warning": "Share this token privately. It is shown once.",
    }


@router.post("/witnesses/list")
def list_witnesses(payload: CaseCredentials, db: DB):
    case = require_case(db, payload)
    rows = db.scalars(
        select(WitnessInvite)
        .where(WitnessInvite.case_id == case.id)
        .order_by(WitnessInvite.created_at.desc())
        .limit(20)
    ).all()
    # Status only: the reporter must never read what a witness wrote.
    return {"items": [status_view(row) for row in rows]}


@router.post("/witnesses/{witness_id}/cancel")
def cancel_witness(witness_id: str, payload: CaseCredentials, db: DB):
    case = require_case(db, payload)
    row = db.get(WitnessInvite, witness_id)
    if not row or row.case_id != case.id:
        raise HTTPException(404, "Witness invitation not found")
    try:
        cancel_invite(db, row, None)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return status_view(row)
