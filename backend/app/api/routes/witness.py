from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

from app.api.deps import DB
from app.api.uploads import receive, start_upload
from app.models import Case, WitnessInvite
from app.schemas import UploadStart
from app.services.witnesses import (
    WITNESS_GUIDANCE,
    by_token,
    limited_case_status,
    submit,
    witness_evidence_item,
    witness_evidence_list,
)

router = APIRouter(prefix="/witness", tags=["witness"])


class WitnessToken(BaseModel):
    token: str = Field(min_length=20, max_length=200)


class WitnessUploadStart(WitnessToken, UploadStart):
    pass


class WitnessSubmit(WitnessToken):
    statement: str = Field(min_length=20, max_length=8000)
    contact: str = Field(default="", max_length=320)
    contact_consent: bool = False
    truth_attested: bool = False


@router.post("/invitation")
def invitation(payload: WitnessToken, db: DB):
    row = by_token(db, payload.token)
    if not row:
        raise HTTPException(404, "Witness invitation is invalid or expired")
    case = db.get(Case, row.case_id)
    status_info = limited_case_status(db, case)
    return {
        "status": row.status,
        "complaint_id": case.complaint_id if case else None,
        "case_title": case.title if case else None,
        **status_info,
        "expires_at": row.expires_at,
        "submitted_at": row.submitted_at,
        "can_upload_evidence": bool(case and case.status != "Closed"),
        "evidence": witness_evidence_list(db, row),
        "guidance": WITNESS_GUIDANCE,
    }


@router.post("/statement", status_code=201)
def witness_statement(payload: WitnessSubmit, db: DB):
    row = by_token(db, payload.token)
    if not row:
        raise HTTPException(404, "Witness invitation is invalid or expired")
    try:
        submit(
            db,
            row,
            payload.statement,
            payload.contact,
            payload.contact_consent,
            payload.truth_attested,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {
        "submitted": True,
        "contact_consent": row.contact_consent,
        "truth_attested": row.truth_attested,
    }


def _open_case(db, token: str) -> tuple[WitnessInvite, Case]:
    row = by_token(db, token.strip()) if 20 <= len(token.strip()) <= 200 else None
    if not row:
        raise HTTPException(404, "Witness invitation is invalid or expired")
    case = db.get(Case, row.case_id)
    if not case or case.status == "Closed":
        raise HTTPException(400, "A closed case cannot accept new witness evidence")
    return row, case


@router.post("/uploads", status_code=201)
def start(payload: WitnessUploadStart, db: DB):
    row, _ = _open_case(db, payload.token)
    return start_upload(db, row.id, payload)


@router.post("/evidence", status_code=201)
def witness_evidence_upload(
    db: DB,
    response: Response,
    token: Annotated[str, Form()],
    approved: Annotated[bool, Form()],
    file: Annotated[UploadFile | None, File()] = None,
    source_url: Annotated[str | None, Form()] = None,
    upload_id: Annotated[str | None, Form(max_length=36)] = None,
    filename: Annotated[str | None, Form(max_length=300)] = None,
    media_type: Annotated[str | None, Form(max_length=100)] = None,
):
    invite, case = _open_case(db, token)
    row, duplicate = receive(
        db,
        case,
        approved=approved,
        file=file,
        upload_id=upload_id,
        filename=filename,
        media_type=media_type,
        source_url=source_url,
        witness_invite_id=invite.id,
    )
    if duplicate:
        response.status_code = 200
    return {**witness_evidence_item(row), "duplicate": duplicate}
