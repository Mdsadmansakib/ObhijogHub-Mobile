"""Large files that arrive in parts, so a lost connection continues where it stopped.

Nothing becomes evidence until every part is here and the whole file has the promised hash.
"""

import hashlib
from datetime import timedelta

from cryptography.exceptions import InvalidTag
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import UploadSession
from app.services import evidence

PART_BYTES = 1024 * 1024
MAX_OPEN = 3
KEEP_HOURS = 24


class WrongOffset(ValueError):
    """The part does not start where the received data ends."""


def _expired(row: UploadSession) -> bool:
    return row.expires_at.replace(tzinfo=row.expires_at.tzinfo or utcnow().tzinfo) <= utcnow()


def _part(row: UploadSession, number: int):
    return evidence._storage_path(f"{row.storage_key}p{number}")


def start(db: Session, owner_id: str, size: int, sha256: str) -> UploadSession:
    """Begin an upload, or return the unfinished one for the same file."""
    if not 0 < size <= evidence.MAX_EVIDENCE_BYTES:
        raise evidence.EvidenceTooLarge("File exceeds the maximum evidence size")
    rows = [
        row
        for row in db.scalars(select(UploadSession).where(UploadSession.owner_id == owner_id))
        if not _expired(row)
    ]
    for row in rows:
        if row.sha256 == sha256 and row.size == size:
            return row
    if len(rows) >= MAX_OPEN:
        raise ValueError("Finish the uploads already in progress first")
    row = UploadSession(
        owner_id=owner_id,
        size=size,
        sha256=sha256,
        received=0,
        parts=0,
        storage_key=evidence.new_storage_key(),
        expires_at=utcnow() + timedelta(hours=KEEP_HOURS),
    )
    db.add(row)
    db.commit()
    return row


def add_part(db: Session, upload_id: str, offset: int, content: bytes) -> UploadSession:
    """`upload_id` is random and known only to the person who started the upload."""
    row = db.get(UploadSession, upload_id, with_for_update=True)
    if row is None or _expired(row):
        raise LookupError("Upload not found or expired")
    if offset != row.received:
        raise WrongOffset(str(row.received))
    if not content or len(content) > PART_BYTES or row.received + len(content) > row.size:
        raise ValueError("Invalid part size")
    path = _part(row, row.parts)
    path.unlink(missing_ok=True)  # Left by a request that stopped before it was recorded.
    evidence._write_encrypted(path, content)
    row.received += len(content)
    row.parts += 1
    db.commit()
    return row


def assemble(db: Session, owner_id: str, upload_id: str) -> bytes:
    row = db.get(UploadSession, upload_id)
    if row is None or row.owner_id != owner_id or _expired(row):
        raise LookupError("Upload not found or expired")
    if row.received != row.size:
        raise ValueError("The upload is not complete")
    try:
        content = b"".join(evidence.read_file(_part(row, n)) for n in range(row.parts))
    except (OSError, InvalidTag) as exc:
        remove(db, row)
        raise ValueError("The upload is damaged. Send the file again.") from exc
    if hashlib.sha256(content).hexdigest() != row.sha256:
        remove(db, row)
        raise ValueError("The file changed while it was being sent. Send it again.")
    return content


def remove(db: Session, row: UploadSession) -> None:
    for number in range(row.parts + 1):  # One more, for a part that was never recorded.
        _part(row, number).unlink(missing_ok=True)
    db.delete(row)
    db.commit()


def finish(db: Session, upload_id: str) -> None:
    if row := db.get(UploadSession, upload_id):
        remove(db, row)


def remove_expired(db: Session) -> dict:
    rows = [row for row in db.scalars(select(UploadSession)) if _expired(row)]
    for row in rows:
        remove(db, row)
    return {"removed": len(rows)}
