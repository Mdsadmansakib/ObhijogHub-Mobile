"""Private evidence vault: sealed like case evidence, but invisible to staff until reported."""

import secrets

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import generate_passphrase, hash_secret
from app.models import Case, Evidence, Vault
from app.services.audit import append_audit
from app.services.cases import check_passphrase
from app.services.evidence import delete_vault_item, flag_explicit

MAX_FILES = 50
MAX_BYTES = 300 * 1024 * 1024


def create(db: Session) -> tuple[Vault, str]:
    passphrase = generate_passphrase()
    row = Vault(
        code="VLT-" + secrets.token_hex(6).upper(), passphrase_hash=hash_secret(passphrase)
    )
    db.add(row)
    db.flush()
    append_audit(db, "vault.created", row.id)
    db.commit()
    return row, passphrase


def authenticate(db: Session, code: str, passphrase: str) -> Vault | None:
    row = db.scalar(select(Vault).where(Vault.code == code.strip().upper()))
    return row if row and check_passphrase(db, row, passphrase) else None


def items(db: Session, vault: Vault) -> list[Evidence]:
    return list(
        db.scalars(
            select(Evidence)
            .where(Evidence.vault_id == vault.id)
            .order_by(Evidence.local_sealed_at)
        )
    )


def check_space(db: Session, vault: Vault, size: int) -> None:
    count, used = db.execute(
        select(func.count(), func.coalesce(func.sum(Evidence.size), 0)).where(
            Evidence.vault_id == vault.id
        )
    ).one()
    if count >= MAX_FILES or used + size > MAX_BYTES:
        raise ValueError("The vault is full")


def report(db: Session, vault: Vault, case: Case, evidence_ids: list[str]) -> int:
    """Hand chosen files to a case, keeping their seal and timestamps. Safe to repeat."""
    moved = 0
    for evidence_id in dict.fromkeys(evidence_ids):
        row = db.get(Evidence, evidence_id, with_for_update=True)
        if row is not None and row.case_id == case.id:
            continue
        if row is None or row.vault_id != vault.id:
            raise LookupError("Vault file not found")
        row.vault_id, row.case_id = None, case.id
        flag_explicit(db, case, row)
        append_audit(db, "vault.item_reported", row.id)
        moved += 1
    db.commit()
    return moved


def delete(db: Session, vault: Vault) -> None:
    for row in items(db, vault):
        delete_vault_item(db, row)
    append_audit(db, "vault.deleted", vault.id)
    db.delete(vault)
    db.commit()
