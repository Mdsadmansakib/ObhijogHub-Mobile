"""Shared steps for receiving a file: whole, or already sent in parts."""

from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from app.api.deps import DB
from app.models import Case, Evidence, Vault
from app.schemas import UploadStart
from app.services import uploads
from app.services.evidence import (
    MAX_EVIDENCE_BYTES,
    EvidenceTooLarge,
    find_duplicate,
    seal,
)
from app.services.evidence_adapters import ScannerUnavailable

router = APIRouter(prefix="/uploads", tags=["uploads"])


class PartOut(BaseModel):
    received: Annotated[int, Field(ge=0)]


def start_upload(db, owner_id: str, payload: UploadStart) -> dict:
    try:
        row = uploads.start(db, owner_id, payload.size, payload.sha256)
    except EvidenceTooLarge as exc:
        raise HTTPException(413, str(exc))
    except ValueError as exc:
        raise HTTPException(429, str(exc))
    return {"upload_id": row.id, "received": row.received, "part_bytes": uploads.PART_BYTES}


@router.put("/{upload_id}", response_model=PartOut)
async def add_part(upload_id: str, offset: int, request: Request, db: DB):
    """The next part of a file. 409 gives the position to continue from."""
    declared = request.headers.get("content-length", "")
    if not declared.isdigit() or int(declared) > uploads.PART_BYTES:
        raise HTTPException(413, "The part is too large")
    content = await request.body()
    try:
        row = await run_in_threadpool(uploads.add_part, db, upload_id, offset, content)
    except LookupError as exc:
        raise HTTPException(404, str(exc))
    except uploads.WrongOffset as exc:
        raise HTTPException(409, {"received": int(str(exc))})
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {"received": row.received}


def _content(db, owner_id: str, file: UploadFile | None, upload_id: str | None) -> bytes:
    if upload_id:
        try:
            return uploads.assemble(db, owner_id, upload_id)
        except LookupError as exc:
            raise HTTPException(404, str(exc))
        except ValueError as exc:
            raise HTTPException(400, str(exc))
    if file is None:
        raise HTTPException(400, "Choose a file")
    # A bounded read prevents untrusted clients from streaming unlimited data into memory.
    return file.file.read(MAX_EVIDENCE_BYTES + 1)


def receive(
    db,
    owner: Case | Vault,
    *,
    approved: bool,
    file: UploadFile | None,
    upload_id: str | None = None,
    filename: str | None = None,
    media_type: str | None = None,
    source_url: str | None = None,
    witness_invite_id: str | None = None,
    capture_details: dict[str, Any] | None = None,
    check=None,
) -> tuple[Evidence, bool]:
    """Seal a file once. Sending the same bytes again returns the first record and True."""
    if not approved:
        raise HTTPException(400, "Explicit approval is required")
    content = _content(db, witness_invite_id or owner.id, file, upload_id)
    if len(content) > MAX_EVIDENCE_BYTES:
        raise HTTPException(413, "File exceeds the maximum evidence size")
    if not content:
        raise HTTPException(400, "The uploaded file is empty")
    row = find_duplicate(db, owner, content, witness_invite_id=witness_invite_id)
    duplicate = row is not None
    if row is None:
        try:
            if check:
                check(len(content))
            row = seal(
                db,
                owner,
                filename or (file.filename if file else None) or "evidence",
                media_type or (file.content_type if file else None) or "",
                content,
                approved,
                source_url,
                uploader_role="witness" if witness_invite_id else "victim",
                witness_invite_id=witness_invite_id,
                capture_details=capture_details,
            )
        except ScannerUnavailable as exc:
            raise HTTPException(503, str(exc))
        except (EvidenceTooLarge, ValueError) as exc:
            # These bytes will never be accepted, so they must not count as an open upload.
            db.rollback()
            if upload_id:
                uploads.finish(db, upload_id)
            raise HTTPException(413 if isinstance(exc, EvidenceTooLarge) else 400, str(exc))
    if upload_id:
        uploads.finish(db, upload_id)
    return row, duplicate
