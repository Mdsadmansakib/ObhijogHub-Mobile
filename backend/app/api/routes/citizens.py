from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, File, Header, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.deps import DB, ReportSubmission, require_citizen
from app.core.config import settings
from app.core.security import phone_lookup
from app.models import Case, CitizenUser, WitnessInvite
from app.schemas import CaseCreate, CaseCreated
from app.services.citizens import (
    complete_onboarding,
    login,
    logout,
    register,
    session_minutes,
    set_verified_phone,
)
from app.services.delivery import DeliveryFailed
from app.services.identity import begin_contact, finish_contact, normalize_phone
from app.services.nid_ocr import store_pending
from app.services.witnesses import cancel_invite, invite, status_view

router = APIRouter(prefix="/citizens", tags=["citizens"])
Citizen = Annotated[CitizenUser, Depends(require_citizen)]


class Credentials(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=12, max_length=200)


class OnboardingIn(BaseModel):
    document_id: str
    confirmed_nid: str = Field(min_length=10, max_length=25)
    full_name: str = Field(min_length=2, max_length=200)
    phone: str = Field(min_length=11, max_length=20)
    date_of_birth: date
    district: str = Field(min_length=2, max_length=120)


class PhoneStart(BaseModel):
    phone: str = Field(min_length=11, max_length=20)


class PhoneVerify(BaseModel):
    challenge_id: str = Field(max_length=36)
    code: str = Field(pattern=r"^[0-9]{6}$")


class WitnessInviteIn(BaseModel):
    label: str = Field(default="", max_length=200)
    relationship: str = Field(default="", max_length=200)


def needs_onboarding(user: CitizenUser) -> bool:
    config = settings()
    return (
        config.national_id_enabled
        and config.require_identity_verification
        and user.onboarding_completed_at is None
    )


def national_id_on() -> None:
    if not settings().national_id_enabled:
        raise HTTPException(403, "This service does not collect National ID")


def session_response(user: CitizenUser, raw: str):
    return {
        "token": raw,
        "expires_in_seconds": session_minutes() * 60,
        "email": user.email,
        "onboarding_required": needs_onboarding(user),
        "identity_verified": user.onboarding_completed_at is not None,
    }


@router.post("/register", status_code=201)
def citizen_register(payload: Credentials, db: DB):
    try:
        user, raw = register(db, payload.email, payload.password)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return session_response(user, raw)


@router.post("/login")
def citizen_login(payload: Credentials, db: DB):
    try:
        result = login(db, payload.email, payload.password)
    except PermissionError as exc:
        raise HTTPException(403, str(exc))
    if result is None:
        raise HTTPException(401, "Invalid email or password")
    user, raw = result
    return session_response(user, raw)


@router.post("/logout", status_code=204)
def citizen_logout(
    db: DB,
    user: Citizen,
    authorization: Annotated[str, Header()],
):
    logout(db, authorization[7:])


@router.get("/me")
def citizen_me(user: Citizen):
    return {
        "email": user.email,
        "onboarding_required": needs_onboarding(user),
        "identity_verified": user.onboarding_completed_at is not None,
        "active": user.active,
        "phone_verified": user.phone_hmac is not None,
        "national_id_enabled": settings().national_id_enabled,
    }


@router.post("/phone/start")
def phone_start(payload: PhoneStart, db: DB, user: Citizen):
    """Verify the account's phone. Only a keyed hash is kept, so one number means one account."""
    try:
        challenge, code = begin_contact(db, user.id, "sms", normalize_phone(payload.phone))
    except DeliveryFailed as exc:
        raise HTTPException(503, str(exc))
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {"challenge_id": challenge.id, "expires_in_seconds": 600, "development_code": code}


@router.post("/phone/verify")
def phone_verify(payload: PhoneVerify, db: DB, user: Citizen):
    try:
        phone = finish_contact(db, user.id, payload.challenge_id, payload.code)
        set_verified_phone(db, user, phone_lookup(phone))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(400, "This phone number already verifies another account")
    except ValueError as exc:
        db.commit()  # Keeps the used code used.
        raise HTTPException(400, str(exc))
    return {"phone_verified": True}


@router.post("/onboarding/nid/extract", dependencies=[Depends(national_id_on)])
async def nid_extract(
    db: DB,
    user: Citizen,
    file: Annotated[UploadFile, File()],
):
    content = await file.read(10 * 1024 * 1024 + 1)
    try:
        row, extraction = store_pending(
            db, user, file.filename or "nid-document", file.content_type or "", content
        )
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(400, str(exc))
    return {
        "document_id": row.id,
        "extracted_nid": extraction.nid,
        "extracted_name": extraction.full_name,
        "extracted_date_of_birth": extraction.date_of_birth,
        "ocr_status": "candidate_found" if any((extraction.nid, extraction.full_name, extraction.date_of_birth)) else "manual_confirmation_required",
        "warning": "Confirm every suggested field against your document. OCR can be wrong.",
    }


@router.post("/onboarding/complete", dependencies=[Depends(national_id_on)])
def onboarding_complete(payload: OnboardingIn, db: DB, user: Citizen):
    try:
        complete_onboarding(
            db,
            user,
            payload.document_id,
            payload.confirmed_nid,
            payload.full_name,
            payload.phone,
            payload.date_of_birth,
            payload.district,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {"onboarding_required": False, "verified": True}


@router.post("/cases", response_model=CaseCreated, status_code=201)
def create_case(
    payload: CaseCreate, user: Citizen, submission: Annotated[ReportSubmission, Depends()]
):
    if needs_onboarding(user):
        raise HTTPException(403, "Complete identity verification before creating a report")
    return submission.create(payload, citizen=user)


@router.post("/cases/{case_id}/witnesses", status_code=201)
def invite_witness(case_id: str, payload: WitnessInviteIn, db: DB, user: Citizen):
    case = db.scalar(select(Case).where(Case.complaint_id == case_id.upper()))
    if not case:
        raise HTTPException(404, "Case not found")
    try:
        row, raw = invite(db, case, user, payload.label, payload.relationship)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {
        "id": row.id,
        "witness_token": raw,
        "expires_at": row.expires_at,
        "warning": "Share this token privately. It is shown once.",
    }


@router.get("/cases/{case_id}/witnesses")
def list_witnesses(case_id: str, db: DB, user: Citizen):
    case = db.scalar(select(Case).where(Case.complaint_id == case_id.upper()))
    if not case or case.citizen_id != user.id:
        raise HTTPException(404, "Case not found")
    rows = db.scalars(
        select(WitnessInvite)
        .where(WitnessInvite.case_id == case.id)
        .order_by(WitnessInvite.created_at.desc())
        .limit(20)
    ).all()
    # Status only: the case owner must never read what a witness wrote.
    return {"items": [status_view(row) for row in rows]}


@router.post("/cases/{case_id}/witnesses/{witness_id}/cancel")
def cancel_witness(case_id: str, witness_id: str, db: DB, user: Citizen):
    case = db.scalar(select(Case).where(Case.complaint_id == case_id.upper()))
    row = db.get(WitnessInvite, witness_id)
    if not case or case.citizen_id != user.id or not row or row.case_id != case.id:
        raise HTTPException(404, "Witness invitation not found")
    try:
        cancel_invite(db, row, user)
    except PermissionError as exc:
        raise HTTPException(403, str(exc))
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return status_view(row)
