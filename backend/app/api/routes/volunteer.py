"""Trained volunteers send support messages by complaint ID and never see the case itself."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import DB, require_role
from app.models import Case, StaffUser
from app.services.workflow import send_message

router = APIRouter(prefix="/volunteer", tags=["volunteers"])


class SupportMessageIn(BaseModel):
    complaint_id: str = Field(min_length=5, max_length=32)
    body: str = Field(min_length=5, max_length=1000)


@router.post("/messages", status_code=201)
def support_message(
    payload: SupportMessageIn,
    db: DB,
    user: Annotated[StaffUser, Depends(require_role("volunteer"))],
):
    case = db.scalar(select(Case).where(Case.complaint_id == payload.complaint_id.strip().upper()))
    if case is None or case.status == "Closed":
        raise HTTPException(404, "No open case has this complaint ID")
    send_message(db, case, user.role, user.id, payload.body)
    return {"sent": True}
