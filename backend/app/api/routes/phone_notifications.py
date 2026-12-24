"""News for the phone's own notifications. The phone asks from time to time, so no push company
learns that somebody uses this service. The answers say only that something is new, never what."""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select

from app.api.deps import DB, require_case, require_staff
from app.core.security import token, token_hash
from app.models import Case, Notification, NotificationDevice, StaffUser
from app.schemas import CaseCredentials

router = APIRouter(tags=["phone notifications"])
MAX_PHONES = 5

Code = Annotated[str, Field(min_length=20, max_length=100)]


class PhoneCode(BaseModel):
    code: Code


class PhoneCodes(BaseModel):
    codes: list[Code] = Field(min_length=1, max_length=20)


class News(BaseModel):
    # False when the code was switched off, so the phone can forget it.
    active: bool
    latest_at: datetime | None


def _latest(db, case_id: str) -> datetime | None:
    return db.scalar(
        select(func.max(Notification.created_at)).where(
            Notification.case_id == case_id,
            Notification.recipient_role == "victim",
            Notification.read_at.is_(None),
        )
    )


@router.post("/cases/notifications/phone", status_code=201)
def turn_on(payload: CaseCredentials, db: DB):
    case = require_case(db, payload)
    older = db.scalars(
        select(NotificationDevice.id)
        .where(NotificationDevice.case_id == case.id)
        .order_by(NotificationDevice.created_at.desc())
        .offset(MAX_PHONES - 1)
    ).all()
    if older:
        db.execute(delete(NotificationDevice).where(NotificationDevice.id.in_(older)))
    raw = token()
    db.add(NotificationDevice(case_id=case.id, token_hash=token_hash(raw)))
    db.commit()
    return {"code": raw, "latest_at": _latest(db, case.id)}


@router.post("/notifications/phone/off", status_code=204)
def turn_off(payload: PhoneCode, db: DB):
    db.execute(
        delete(NotificationDevice).where(NotificationDevice.token_hash == token_hash(payload.code))
    )
    db.commit()


@router.post("/notifications/phone/check", response_model=list[News])
def check(payload: PhoneCodes, db: DB):
    """In the order the codes were sent."""
    hashes = [token_hash(code) for code in payload.codes]
    cases = dict(
        db.execute(
            select(NotificationDevice.token_hash, NotificationDevice.case_id).where(
                NotificationDevice.token_hash.in_(hashes)
            )
        ).all()
    )
    return [
        {"active": item in cases, "latest_at": _latest(db, cases[item]) if item in cases else None}
        for item in hashes
    ]


@router.get("/staff/notifications/latest", response_model=News)
def staff_news(db: DB, user: Annotated[StaffUser, Depends(require_staff)]):
    """The newest thing waiting for this person: a new or flagged case, or one sent to their unit."""
    latest = None
    if user.role in ("reviewer", "administrator"):
        moments = (
            db.scalar(select(func.max(Case.created_at))),
            db.scalar(
                select(func.max(Notification.created_at)).where(
                    Notification.recipient_role == "reviewer"
                )
            ),
        )
        latest = max((moment for moment in moments if moment), default=None)
    elif user.role in ("officer", "supervisor") and user.unit_id:
        latest = db.scalar(
            select(func.max(Case.unit_clock_started_at)).where(Case.routed_unit_id == user.unit_id)
        )
    return {"active": True, "latest_at": latest}
