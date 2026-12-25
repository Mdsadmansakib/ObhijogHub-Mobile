"""Private evidence vault, opened with its own code and passphrase."""

from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    Header,
    HTTPException,
    Request,
    Response,
    UploadFile,
)
from pydantic import BaseModel, Field

from app.api.deps import DB, require_case
from app.api.files import pdf_response
from app.api.routes.evidence import camera_details, metadata
from app.api.uploads import receive, start_upload
from app.models import Evidence, Vault
from app.schemas import CaseCredentials, UploadStart
from app.services import modules, vault
from app.services.case_pdf import access_card
from app.services.evidence import delete_vault_item, read_derivative, read_verified
from app.services.reporting import TooManyReports, count_report


def module_on(db: DB) -> None:
    if not modules.enabled(db, "vault"):
        raise HTTPException(403, "The evidence vault is switched off")


# Opening, moving and deleting stay possible after the module is switched off, so nobody is locked
# out of their own files.
router = APIRouter(prefix="/vault", tags=["evidence vault"])


class VaultCredentials(BaseModel):
    vault_code: str = Field(min_length=5, max_length=32)
    passphrase: str = Field(min_length=11, max_length=200)


class VaultUploadStart(VaultCredentials, UploadStart):
    pass


class VaultReport(VaultCredentials):
    complaint_id: str = Field(min_length=5, max_length=32)
    case_passphrase: str = Field(min_length=11, max_length=200)
    evidence_ids: list[str] = Field(min_length=1, max_length=vault.MAX_FILES)


def require_vault(db, credentials: VaultCredentials) -> Vault:
    row = vault.authenticate(db, credentials.vault_code, credentials.passphrase)
    if row is None:
        raise HTTPException(401, "Invalid vault credentials")
    return row


def _item(db, credentials: VaultCredentials, evidence_id: str) -> Evidence:
    owner = require_vault(db, credentials)
    row = db.get(Evidence, evidence_id)
    if row is None or row.vault_id != owner.id:
        raise HTTPException(404, "Vault file not found")
    return row


@router.post("", status_code=201, dependencies=[Depends(module_on)])
def create(
    db: DB,
    request: Request,
    x_device_id: Annotated[str | None, Header(min_length=16, max_length=100)] = None,
):
    device = x_device_id or (request.client.host if request.client else "unknown")
    try:
        count_report(db, f"vault:{device}")
    except TooManyReports as exc:
        raise HTTPException(429, str(exc))
    row, passphrase = vault.create(db)
    return {
        "vault_code": row.code,
        "passphrase": passphrase,
        "warning": "Save this passphrase now. It is shown once and cannot be recovered.",
    }


@router.post("/access-card")
def access_card_pdf(payload: VaultCredentials, db: DB):
    """The vault code and passphrase to keep. The server does not store the passphrase."""
    row = require_vault(db, payload)
    passphrase = " ".join(payload.passphrase.split())
    content = access_card("Vault code / ভল্ট কোড", row.code, passphrase)
    return pdf_response(content, f"{row.code}-sign-in.pdf")


@router.post("/open")
def open_vault(payload: VaultCredentials, db: DB):
    items = vault.items(db, require_vault(db, payload))
    return {
        "items": [metadata(row) for row in items],
        "used_bytes": sum(row.size for row in items),
        "max_bytes": vault.MAX_BYTES,
        "max_files": vault.MAX_FILES,
    }


@router.post("/uploads", status_code=201, dependencies=[Depends(module_on)])
def start(payload: VaultUploadStart, db: DB):
    return start_upload(db, require_vault(db, payload).id, payload)


@router.post("/upload", status_code=201, dependencies=[Depends(module_on)])
def upload(
    db: DB,
    response: Response,
    vault_code: Annotated[str, Form(max_length=32)],
    passphrase: Annotated[str, Form(max_length=200)],
    approved: Annotated[bool, Form()],
    file: Annotated[UploadFile | None, File()] = None,
    source_url: Annotated[str | None, Form()] = None,
    upload_id: Annotated[str | None, Form(max_length=36)] = None,
    filename: Annotated[str | None, Form(max_length=300)] = None,
    media_type: Annotated[str | None, Form(max_length=100)] = None,
    camera: Annotated[str | None, Form(max_length=2000)] = None,
):
    owner = vault.authenticate(db, vault_code, passphrase)
    if owner is None:
        raise HTTPException(401, "Invalid vault credentials")
    row, duplicate = receive(
        db,
        owner,
        approved=approved,
        file=file,
        upload_id=upload_id,
        filename=filename,
        media_type=media_type,
        source_url=source_url,
        capture_details=camera_details(db, camera),
        check=lambda size: vault.check_space(db, owner, size),
    )
    if duplicate:
        response.status_code = 200
    return {**metadata(row), "duplicate": duplicate}


@router.post("/report")
def report(payload: VaultReport, db: DB):
    """Move chosen files into a case the same person holds. Repeating the call is safe."""
    owner = require_vault(db, payload)
    case = require_case(
        db, CaseCredentials(complaint_id=payload.complaint_id, passphrase=payload.case_passphrase)
    )
    try:
        moved = vault.report(db, owner, case, payload.evidence_ids)
    except LookupError as exc:
        db.rollback()
        raise HTTPException(404, str(exc))
    return {"moved": moved}


@router.post("/delete", status_code=204)
def delete(payload: VaultCredentials, db: DB):
    vault.delete(db, require_vault(db, payload))


@router.post("/{evidence_id}/preview")
def preview(evidence_id: str, payload: VaultCredentials, db: DB):
    row = _item(db, payload, evidence_id)
    try:
        content = read_derivative(db, row, None, "vault.item_previewed")
    except ValueError as exc:
        raise HTTPException(409, str(exc))
    return _file(content, "image/png")


@router.post("/{evidence_id}/download")
def download(evidence_id: str, payload: VaultCredentials, db: DB):
    row = _item(db, payload, evidence_id)
    try:
        content = read_verified(db, row)
    except ValueError as exc:
        raise HTTPException(409, str(exc))
    return _file(content, "application/octet-stream")


@router.post("/{evidence_id}/delete", status_code=204)
def delete_item(evidence_id: str, payload: VaultCredentials, db: DB):
    delete_vault_item(db, _item(db, payload, evidence_id))


def _file(content: bytes, media_type: str) -> Response:
    return Response(
        content,
        media_type=media_type,
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )
