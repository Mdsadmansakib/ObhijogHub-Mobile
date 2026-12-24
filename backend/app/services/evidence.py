"""Approved evidence sealing and live integrity verification."""

import hashlib
import json
import os
import secrets
from datetime import datetime
from io import BytesIO
from pathlib import Path
from typing import Any

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from PIL import Image, UnidentifiedImageError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import _key, decrypt_identity, encrypt_identity, utcnow
from app.models import Case, Evidence, Vault
from app.services import forensics, trusted_time
from app.services.audit import append_audit
from app.services.evidence_adapters import (
    ScannerUnavailable,
    request_trusted_timestamp,
    scan_for_malware,
)
from app.services.forensic_models import request_model_checks, request_nudity_score
from app.services.forensics import AUDIO_TYPES, FORENSIC_TYPES, IMAGE_TYPES
from app.services.triage import NUDITY_THRESHOLD, raise_for_signals

SIGNATURES = {
    "image/png": (b"\x89PNG\r\n\x1a\n", 25 * 1024 * 1024),
    "image/jpeg": (b"\xff\xd8\xff", 25 * 1024 * 1024),
    "application/pdf": (b"%PDF-", 25 * 1024 * 1024),
    "video/mp4": (b"\x00\x00", 100 * 1024 * 1024),
    # Audio for the voice-clone warning. MP3 and M4A are checked by the rules below.
    "audio/mpeg": (b"", 25 * 1024 * 1024),
    "audio/wav": (b"RIFF", 25 * 1024 * 1024),
    "audio/ogg": (b"OggS", 25 * 1024 * 1024),
    "audio/mp4": (b"", 25 * 1024 * 1024),
}
MAX_EVIDENCE_BYTES = max(limit for _, limit in SIGNATURES.values())
MEDIA_TYPE_ALIASES = {
    "image/jpg": "image/jpeg",
    "image/pjpeg": "image/jpeg",
    "audio/mp3": "audio/mpeg",
    "audio/x-wav": "audio/wav",
    "audio/wave": "audio/wav",
    "audio/vnd.wave": "audio/wav",
    "audio/x-m4a": "audio/mp4",
    "audio/m4a": "audio/mp4",
}


class EvidenceTooLarge(ValueError):
    """Raised when content exceeds the limit for its declared media type."""


def normalise_media_type(media_type: str) -> str:
    """Drop parameters and case so `image/JPEG; charset=x` matches the allowlist."""
    base = media_type.split(";", 1)[0].strip().lower()
    return MEDIA_TYPE_ALIASES.get(base, base)


def owned_by(owner: Case | Vault):
    """Evidence belongs to a case, or to a private vault until its owner reports."""
    return (Evidence.vault_id if isinstance(owner, Vault) else Evidence.case_id) == owner.id


def find_duplicate(
    db: Session, owner: Case | Vault, content: bytes, witness_invite_id: str | None = None
) -> Evidence | None:
    """Return already-sealed evidence with identical bytes so retried uploads are idempotent."""
    digest = hashlib.sha256(content).hexdigest()
    query = select(Evidence).where(owned_by(owner), Evidence.sha256 == digest)
    if witness_invite_id is not None:
        query = query.where(Evidence.witness_invite_id == witness_invite_id)
    else:
        query = query.where(Evidence.witness_invite_id.is_(None))
    return db.scalar(query.limit(1))


def _storage_path(key: str) -> Path:
    if not key.isascii() or not key.isalnum():
        raise ValueError("Invalid storage key")
    root = Path(settings().evidence_storage_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root / key


def _valid_content(media_type: str, content: bytes) -> bool:
    if media_type not in SIGNATURES:
        return False
    signature, limit = SIGNATURES[media_type]
    if not content or len(content) > limit or not content.startswith(signature):
        return False
    if media_type == "audio/wav":
        return content[8:12] == b"WAVE"
    if media_type == "audio/mpeg":
        # An ID3 tag, or an MPEG audio frame sync (11 set bits).
        return content.startswith(b"ID3") or (
            len(content) > 1 and content[0] == 0xFF and content[1] & 0xE0 == 0xE0
        )
    return media_type not in ("video/mp4", "audio/mp4") or content[4:8] == b"ftyp"


def _sanitised_image(media_type: str, content: bytes) -> bytes | None:
    if media_type not in ("image/png", "image/jpeg"):
        return None
    try:
        with Image.open(BytesIO(content)) as image:
            if image.width * image.height > 25_000_000:
                raise ValueError("Image dimensions exceed the limit")
            if image.format != ("PNG" if media_type == "image/png" else "JPEG"):
                raise ValueError("Image content does not match media type")
            image.verify()
        with Image.open(BytesIO(content)) as image:
            output = BytesIO()
            image.convert("RGB").save(
                output, format="PNG"
            )  # Re-encode without EXIF/location metadata.
            return output.getvalue()
    except (UnidentifiedImageError, OSError) as exc:
        raise ValueError("Invalid image content") from exc


def new_storage_key() -> str:
    return secrets.token_hex(24)


def read_file(path: Path) -> bytes:
    encrypted = path.read_bytes()
    return AESGCM(_key("evidence_key_base64")).decrypt(encrypted[:12], encrypted[12:], None)


def _write_encrypted(path: Path, content: bytes) -> None:
    nonce = secrets.token_bytes(12)
    encrypted = nonce + AESGCM(_key("evidence_key_base64")).encrypt(nonce, content, None)
    with path.open("xb") as file:
        file.write(encrypted)
        file.flush()
        os.fsync(file.fileno())
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass


def seal(
    db: Session,
    owner: Case | Vault,
    filename: str,
    media_type: str,
    content: bytes,
    approved: bool,
    source_url: str | None = None,
    *,
    uploader_role: str = "victim",
    witness_invite_id: str | None = None,
    capture_time: datetime | None = None,
    capture_details: dict[str, Any] | None = None,
) -> Evidence:
    if settings().app_env != "development" and not settings().clamav_host:
        raise ScannerUnavailable("Evidence upload is off until a malware scanner is configured")
    if uploader_role not in ("victim", "witness"):
        raise ValueError("Invalid uploader role")
    if uploader_role == "witness" and not witness_invite_id:
        raise ValueError("Witness invitation is required for witness evidence")
    if not approved:
        raise ValueError(
            "Explicit witness approval is required before upload"
            if uploader_role == "witness"
            else "Explicit victim approval is required before upload"
        )
    media_type = normalise_media_type(media_type)
    if media_type in SIGNATURES and len(content) > SIGNATURES[media_type][1]:
        raise EvidenceTooLarge(
            f"File exceeds the {SIGNATURES[media_type][1] // (1024 * 1024)} MB limit "
            f"for {media_type}"
        )
    if not _valid_content(media_type, content):
        raise ValueError("Unsupported or invalid file content")
    if source_url and (
        len(source_url) > 2000 or not source_url.startswith(("https://", "http://"))
    ):
        raise ValueError("Source URL must be an HTTP(S) URL of at most 2000 characters")
    name = Path(filename.replace("\\", "/")).name[:200] or "evidence"
    scanned = scan_for_malware(content)
    derivative = _sanitised_image(media_type, content)
    digest = hashlib.sha256(content).hexdigest()
    timestamp = request_trusted_timestamp(digest)
    nudity = request_nudity_score(derivative) if derivative else None
    key = new_storage_key()
    path = _storage_path(key)
    derivative_key = new_storage_key() if derivative else None
    derivative_path = _storage_path(derivative_key) if derivative_key else None
    try:
        _write_encrypted(path, content)
        if derivative_path and derivative:
            _write_encrypted(derivative_path, derivative)
        row = Evidence(
            case_id=None if isinstance(owner, Vault) else owner.id,
            vault_id=owner.id if isinstance(owner, Vault) else None,
            original_filename=name,
            media_type=media_type,
            size=len(content),
            sha256=digest,
            storage_key=key,
            derivative_storage_key=derivative_key,
            derivative_sha256=hashlib.sha256(derivative).hexdigest() if derivative else None,
            uploader_role=uploader_role,
            witness_invite_id=witness_invite_id,
            source_url=source_url,
            capture_time=capture_time,
            local_sealed_at=utcnow(),
            trusted_timestamp_reference=timestamp.authority if timestamp else None,
            trusted_timestamp_token=timestamp.token if timestamp else None,
            trusted_timestamp_at=timestamp.time if timestamp else None,
            malware_scanned=scanned,
            nudity_score=nudity,
            capture_details_encrypted=(
                encrypt_identity(json.dumps(capture_details)) if capture_details else None
            ),
        )
        db.add(row)
        db.flush()
        append_audit(
            db,
            "evidence.witness_sealed" if uploader_role == "witness" else "evidence.sealed",
            row.id,
            witness_invite_id if uploader_role == "witness" else None,
        )
        if isinstance(owner, Case):
            flag_explicit(db, owner, row)
        db.commit()
        return row
    except Exception:
        db.rollback()
        path.unlink(missing_ok=True)
        if derivative_path:
            derivative_path.unlink(missing_ok=True)
        raise


def flag_explicit(db: Session, case: Case, row: Evidence) -> None:
    """A likely intimate image makes the case Critical. The caller commits."""
    if (row.nudity_score or 0) >= NUDITY_THRESHOLD:
        raise_for_signals(db, case, {"intimate_image"})


def possibly_explicit(row: Evidence) -> bool:
    """Unknown images count as explicit, so a missing model never means an uncovered picture."""
    return row.derivative_storage_key is not None and (
        row.nudity_score is None or row.nudity_score >= NUDITY_THRESHOLD
    )


def capture_details(row: Evidence) -> dict | None:
    if not row.capture_details_encrypted:
        return None
    return json.loads(decrypt_identity(row.capture_details_encrypted))


def delete_vault_item(db: Session, row: Evidence) -> None:
    """Only for files its owner has not reported yet. Case evidence can never be deleted here."""
    if row.vault_id is None or row.case_id is not None:
        raise ValueError("Reported evidence cannot be deleted")
    keys = [row.storage_key, row.derivative_storage_key]
    append_audit(db, "vault.item_deleted", row.id)
    db.delete(row)
    db.commit()
    for key in filter(None, keys):
        _storage_path(key).unlink(missing_ok=True)


def read_verified(db: Session, row: Evidence, actor_id: str | None = None) -> bytes:
    try:
        content = read_file(_storage_path(row.storage_key))
    except (OSError, ValueError, InvalidTag, RuntimeError):
        row.integrity_failed = True
        append_audit(db, "evidence.integrity_failed", row.id, actor_id)
        db.commit()
        raise ValueError("Evidence cannot be verified")
    if hashlib.sha256(content).hexdigest() != row.sha256:
        row.integrity_failed = True
        append_audit(db, "evidence.integrity_failed", row.id, actor_id)
        db.commit()
        raise ValueError("Evidence hash mismatch")
    if row.trusted_timestamp_token:
        try:
            trusted_time.verify(row.trusted_timestamp_token, row.sha256)
        except trusted_time.UntrustedAuthority:
            pass  # The file is unchanged; the CA bundle dropped an old authority.
        except trusted_time.TimestampError as exc:
            row.integrity_failed = True
            append_audit(db, "evidence.integrity_failed", row.id, actor_id)
            db.commit()
            raise ValueError("Evidence timestamp cannot be verified") from exc
    append_audit(db, "evidence.viewed_verified", row.id, actor_id)
    db.commit()
    return content


def analyse_content(row: Evidence, content: bytes) -> dict:
    """Forensic report for already-verified bytes, including model checks when configured."""
    kind = "audio" if row.media_type in AUDIO_TYPES else "image"
    return forensics.analyse(
        content,
        row.media_type,
        row.sha256,
        row.local_sealed_at,
        request_model_checks(content, kind),
    )


def forensic_report(db: Session, row: Evidence, actor_id: str | None = None) -> dict:
    """Run forensics on the hash-verified original; the report never stores the content."""
    if row.media_type not in FORENSIC_TYPES:
        return forensics.not_applicable(row.media_type)
    content = read_verified(db, row, actor_id)
    try:
        report = analyse_content(row, content)
    except forensics.ForensicsUnavailable as exc:
        raise ValueError(str(exc)) from exc
    append_audit(db, "evidence.forensics_run", row.id, actor_id)
    db.commit()
    return report


def forensic_error_map(db: Session, row: Evidence, actor_id: str | None = None) -> bytes:
    """The error level map shows image content, so callers must treat it as a deliberate reveal."""
    if row.media_type not in IMAGE_TYPES:
        raise ValueError("Error level analysis applies to JPEG and PNG images only")
    content = read_verified(db, row, actor_id)
    try:
        result = forensics.error_level_map(content)
    except forensics.ForensicsUnavailable as exc:
        raise ValueError(str(exc)) from exc
    append_audit(db, "evidence.forensics_map_viewed", row.id, actor_id)
    db.commit()
    return result


def read_staff_derivative(db: Session, row: Evidence, staff_id: str) -> bytes:
    return read_derivative(db, row, staff_id, "evidence.staff_reveal")


def read_derivative(db: Session, row: Evidence, actor_id: str | None, action: str) -> bytes:
    """Return the verified copy without metadata or location, recording who received it."""
    if not row.derivative_storage_key or not row.derivative_sha256:
        raise ValueError("No sanitised image copy is available")
    read_verified(db, row, actor_id)
    try:
        derivative = read_file(_storage_path(row.derivative_storage_key))
    except (OSError, ValueError, InvalidTag, RuntimeError) as exc:
        row.integrity_failed = True
        append_audit(db, "evidence.derivative_failed", row.id, actor_id)
        db.commit()
        raise ValueError("Sanitised copy cannot be verified") from exc
    if hashlib.sha256(derivative).hexdigest() != row.derivative_sha256:
        row.integrity_failed = True
        append_audit(db, "evidence.derivative_failed", row.id, actor_id)
        db.commit()
        raise ValueError("Sanitised copy hash mismatch")
    append_audit(db, action, row.id, actor_id)
    db.commit()
    return derivative


def add_missing_timestamps(db: Session) -> dict:
    """Ask again for files sealed while the timestamp authority could not be reached."""
    if not settings().timestamp_url:
        return {"added": 0}
    rows = db.scalars(
        select(Evidence)
        .where(Evidence.trusted_timestamp_at.is_(None), Evidence.integrity_failed.is_(False))
        .order_by(Evidence.local_sealed_at)
        .limit(20)
    ).all()
    added = 0
    for row in rows:
        timestamp = request_trusted_timestamp(row.sha256)
        if timestamp is None:
            break  # Still unreachable; the next sweep tries again.
        row.trusted_timestamp_reference = timestamp.authority
        row.trusted_timestamp_token = timestamp.token
        row.trusted_timestamp_at = timestamp.time
        append_audit(db, "evidence.timestamp_added", row.id)
        db.commit()
        added += 1
    return {"added": added}
