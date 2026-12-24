from typing import Annotated, Literal

from fastapi import APIRouter, File, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import select

from app.api.deps import DB, require_case
from app.api.uploads import receive, start_upload
from app.models import Evidence
from app.schemas import CaseCredentials, UploadStart
from app.services import modules
from app.services.evidence import (
    capture_details,
    forensic_error_map,
    forensic_report,
    possibly_explicit,
    read_derivative,
    read_verified,
)
from app.services.evidence_adapters import scan_status, timestamp_status
from app.services.forensics import FORENSIC_TYPES

router = APIRouter(prefix="/evidence", tags=["evidence"])


class CameraDetails(BaseModel):
    """What the in-app camera recorded at the moment of capture, as the phone reported it."""

    captured_at: str = Field(max_length=40)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    accuracy_metres: float | None = Field(default=None, ge=0)
    location: Literal["recorded", "not_allowed", "unavailable", "off"]
    device: str = Field(max_length=200)
    system: str = Field(max_length=100)


class CaseUploadStart(CaseCredentials, UploadStart):
    pass


def metadata(row: Evidence):
    return {
        "evidence_id": row.id,
        "filename": row.original_filename,
        "media_type": row.media_type,
        "size": row.size,
        "sha256": row.sha256,
        "uploader_role": row.uploader_role,
        "local_sealed_at": row.local_sealed_at,
        "trusted_timestamp": row.trusted_timestamp_reference,
        "trusted_timestamp_at": row.trusted_timestamp_at,
        "timestamp_status": timestamp_status(row),
        "malware_scan_status": scan_status(row),
        "integrity_failed": row.integrity_failed,
        "forensics_available": row.media_type in FORENSIC_TYPES,
        "sanitised_copy_available": bool(row.derivative_storage_key),
        "possibly_explicit": possibly_explicit(row),
        "nudity_checked": row.nudity_score is not None,
        # Witnesses see a separate, shorter record, so this reaches only the person reporting.
        "camera": capture_details(row) if row.uploader_role == "victim" else None,
    }


def camera_details(db, raw: str | None) -> dict | None:
    if not raw:
        return None
    if not modules.enabled(db, "verified_camera"):
        raise HTTPException(403, "The in-app camera is switched off")
    try:
        return CameraDetails.model_validate_json(raw).model_dump()
    except ValidationError:
        raise HTTPException(422, "Invalid camera details")


@router.post("/uploads", status_code=201)
def start(payload: CaseUploadStart, db: DB):
    return start_upload(db, require_case(db, payload).id, payload)


@router.post("/upload", status_code=201)
def upload(
    db: DB,
    response: Response,
    complaint_id: Annotated[str, Form()],
    passphrase: Annotated[str, Form()],
    approved: Annotated[bool, Form()],
    file: Annotated[UploadFile | None, File()] = None,
    source_url: Annotated[str | None, Form()] = None,
    upload_id: Annotated[str | None, Form(max_length=36)] = None,
    filename: Annotated[str | None, Form(max_length=300)] = None,
    media_type: Annotated[str | None, Form(max_length=100)] = None,
    camera: Annotated[str | None, Form(max_length=2000)] = None,
):
    """Seal one file, sent here whole or earlier in parts (`upload_id`)."""
    row, duplicate = receive(
        db,
        require_case(db, CaseCredentials(complaint_id=complaint_id, passphrase=passphrase)),
        approved=approved,
        file=file,
        upload_id=upload_id,
        filename=filename,
        media_type=media_type,
        source_url=source_url,
        capture_details=camera_details(db, camera),
    )
    if duplicate:
        response.status_code = 200
    return {**metadata(row), "duplicate": duplicate}


@router.post("/{evidence_id}/download")
def download(evidence_id: str, payload: CaseCredentials, db: DB):
    case = require_case(db, payload)
    row = db.get(Evidence, evidence_id)
    if not row or row.case_id != case.id:
        raise HTTPException(404, "Evidence not found")
    try:
        content = read_verified(db, row)
    except ValueError as exc:
        raise HTTPException(409, str(exc))
    return Response(
        content,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="{row.id}"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


def _case_evidence(db, evidence_id: str, payload: CaseCredentials) -> Evidence:
    case = require_case(db, payload)
    row = db.get(Evidence, evidence_id)
    if not row or row.case_id != case.id:
        raise HTTPException(404, "Evidence not found")
    return row


def _png(content: bytes) -> Response:
    return Response(
        content,
        media_type="image/png",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.post("/{evidence_id}/forensics")
def forensics(evidence_id: str, payload: CaseCredentials, db: DB):
    """Signs of manipulation with reasons and a plain-Bangla summary for the victim."""
    row = _case_evidence(db, evidence_id, payload)
    try:
        return {"evidence_id": row.id, **forensic_report(db, row)}
    except ValueError as exc:
        raise HTTPException(409, str(exc))


@router.post("/{evidence_id}/forensics/error-map")
def forensics_error_map(evidence_id: str, payload: CaseCredentials, db: DB):
    row = _case_evidence(db, evidence_id, payload)
    try:
        return _png(forensic_error_map(db, row))
    except ValueError as exc:
        raise HTTPException(409, str(exc))


@router.post("/{evidence_id}/sanitised")
def sanitised_copy(evidence_id: str, payload: CaseCredentials, db: DB):
    """A copy without metadata or location, safe for the victim to use in a reverse image search."""
    row = _case_evidence(db, evidence_id, payload)
    try:
        return _png(read_derivative(db, row, None, "evidence.victim_sanitised_copy"))
    except ValueError as exc:
        raise HTTPException(409, str(exc))


@router.post("/certificate")
def certificate(payload: CaseCredentials, db: DB):
    case = require_case(db, payload)
    rows = db.scalars(
        select(Evidence).where(Evidence.case_id == case.id).order_by(Evidence.local_sealed_at)
    ).all()
    return {"complaint_id": case.complaint_id, "items": [metadata(row) for row in rows]}


@router.post("/{evidence_id}/timestamp")
def timestamp_token(evidence_id: str, payload: CaseCredentials, db: DB):
    """The signed RFC 3161 token, which anyone can check with standard tools such as OpenSSL."""
    row = _case_evidence(db, evidence_id, payload)
    if not row.trusted_timestamp_token:
        raise HTTPException(404, "This file has no trusted timestamp yet")
    return Response(
        row.trusted_timestamp_token,
        media_type="application/timestamp-token",
        headers={
            "Content-Disposition": f'attachment; filename="{row.id}.tst"',
            "Cache-Control": "no-store",
        },
    )
