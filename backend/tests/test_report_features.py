"""Vault, resumable uploads, trusted time, scanning, messages, AI severity and optional modules."""

import hashlib
import json
import socket
import struct
import threading
from datetime import timedelta
from io import BytesIO
from pathlib import Path

import httpx
import pymupdf
import pytest
from PIL import Image
from sqlalchemy import select

from app.core.config import settings
from app.core.security import decrypt_identity, encrypt_identity, utcnow
from app.models import (
    AbuseCategory,
    Case,
    CaseEvent,
    CitizenUser,
    Evidence,
    Identity,
    OutboundMessage,
    PageComment,
    PageConnection,
    UploadSession,
    Vault,
)
from app.services import (
    delivery,
    evidence_adapters,
    modules,
    pages,
    text_model,
    triage,
    trusted_time,
    uploads,
)
from app.services import evidence as evidence_service
from app.services.audit import verify_chain
from app.services.cases import create_anonymous
from app.services.staff import create_staff
from app.services.workflow import review_case, send_message

API = "/api/v1"
HERE = Path(__file__).parent
CALM = "Somebody keeps writing comments under my pictures and I want advice."
# A real DigiCert token for this hash, made from random bytes.
TOKEN = (HERE / "timestamp_token.der").read_bytes()
TOKEN_HASH = "74f063ebc077c2e7f2101d4e3d8901e7e26e0604f98e7ea105f9f2d2c4a382bf"


def configure(monkeypatch, **values):
    for name, value in values.items():
        monkeypatch.setenv(name.upper(), str(value))
    settings.cache_clear()


def png(colour="teal", size=(40, 30)) -> bytes:
    output = BytesIO()
    Image.new("RGB", size, colour).save(output, "PNG")
    return output.getvalue()


@pytest.fixture(autouse=True)
def storage(monkeypatch, tmp_path):
    monkeypatch.setenv("EVIDENCE_STORAGE_DIR", str(tmp_path / "files"))
    settings.cache_clear()
    return tmp_path / "files"


def new_case(client, **extra) -> dict:
    answer = client.post(
        f"{API}/cases/anonymous",
        json={"title": "Online trouble", "description": CALM, "targeted_person": True, **extra},
    )
    assert answer.status_code == 201, answer.text
    return {key: answer.json()[key] for key in ("complaint_id", "passphrase")}


def upload(client, path, credentials, content, name="a.png", kind="image/png", **data):
    return client.post(
        f"{API}/{path}",
        data={**credentials, "approved": "true", **data},
        files={"file": (name, content, kind)},
    )


# Text model and severity


def test_server_and_phone_give_the_same_suggestions():
    """Expected values come from running the screenshot tool's own JavaScript."""
    for item in json.loads((HERE / "text_model_expected.json").read_text(encoding="utf-8")):
        found = text_model.detect(item["text"])
        assert found == pytest.approx(item["labels"], abs=0.011), item["text"]
        overall = text_model.model().predict(item["text"])["any_abuse"]
        assert overall == pytest.approx(item["any"], abs=1e-6)
    assert text_model.detect("  ") == {}


@pytest.mark.parametrize(
    ("text", "signal", "severity"),
    [
        ("He says he will kill you if you go outside tomorrow.", "threat_to_life", "Critical"),
        ("সে লিখেছে তোকে মেরে ফেলব, বাসা থেকে বের হলে।", "threat_to_life", "Critical"),
        ("টাকা না দিলে তোমার ছবি ভাইরাল করে দেব বলে হুমকি দিচ্ছে", "sextortion", "Critical"),
        ("আমি আর বাঁচতে চাই না, এসব আর সহ্য হচ্ছে না আমার", "self_harm", "Critical"),
    ],
)
def test_ai_raises_severity_and_says_so(db, text, signal, severity):
    case, _ = create_anonymous(db, "Please help me", text, True)
    assert case.severity == severity
    assert signal in triage.all_signals(case)
    assert json.loads(case.safety_signals) == []  # The reporter's own answers stay as given.
    events = db.scalars(select(CaseEvent).where(CaseEvent.case_id == case.id)).all()
    assert [event.actor_role for event in events].count("system") == 1
    assert "reviewer will confirm" in events[-1].reason or "reviewer will confirm" in events[0].reason
    assert verify_chain(db)


@pytest.mark.parametrize(
    "text",
    [
        CALM,
        "Someone opened a page with my name and photo, his number is 01712345678.",
        "আমার নামে একটা পেজ খুলে আমার ছবি ব্যবহার করছে, কী করব বুঝতে পারছি না।",
        "My friend and I had a killer time at the concert but her page was copied.",
    ],
)
def test_ordinary_reports_are_not_raised(db, text):
    case, _ = create_anonymous(db, "Please help me", text, True)
    assert case.severity == "Low", triage.all_signals(case)


def test_reviewer_decision_is_not_undone_by_a_repeated_signal(db):
    case, _ = create_anonymous(db, "Threat", "He will kill you, that is what he wrote.", True)
    reviewer, _ = create_staff(db, "r@example.test", "long secure password", "reviewer")
    review_case(db, case, reviewer, "Low", None, "This was a line from a film")
    send_message(db, case, "victim", None, "He wrote again: I will kill you.")
    assert case.severity == "Low"
    send_message(db, case, "victim", None, "আমি আর বাঁচতে চাই না")
    assert case.severity == "Critical"


def test_next_steps_use_what_the_ai_found(http_client):
    client, _ = http_client
    case = new_case(client, description="আমি আর বাঁচতে চাই না, সবাই আমাকে নিয়ে হাসছে।")
    steps = client.post(f"{API}/cases/next-steps", json=case).json()
    assert steps["critical"] and steps["raised_automatically"] and steps["self_harm_support"]


# Trusted time


def test_real_token_verifies_and_changes_are_refused(monkeypatch):
    checked = trusted_time.verify(TOKEN, TOKEN_HASH)
    assert checked.time.year == 2026 and "DigiCert" in checked.authority
    with pytest.raises(trusted_time.TimestampError, match="different file"):
        trusted_time.verify(TOKEN, "0" * 64)
    with pytest.raises(trusted_time.TimestampError, match="different request"):
        trusted_time.verify(TOKEN, TOKEN_HASH, nonce=1)
    for position in (150, 2000, len(TOKEN) - 5):
        changed = bytearray(TOKEN)
        changed[position] ^= 1
        with pytest.raises(trusted_time.TimestampError):
            trusted_time.verify(bytes(changed), TOKEN_HASH)
    with pytest.raises(trusted_time.TimestampError):
        trusted_time.verify(b"junk", TOKEN_HASH)
    monkeypatch.setattr(trusted_time, "trusted_roots", list)
    with pytest.raises(trusted_time.UntrustedAuthority):
        trusted_time.verify(TOKEN, TOKEN_HASH)


def test_missing_timestamps_are_added_later(db, monkeypatch):
    case, _ = create_anonymous(db, "Online trouble", CALM, True)
    configure(monkeypatch, timestamp_url="http://tsa.test")

    def down(*_, **__):
        raise httpx.ConnectError("down")

    monkeypatch.setattr(trusted_time.httpx, "post", down)
    row = evidence_service.seal(db, case, "a.png", "image/png", png(), True)
    assert row.trusted_timestamp_at is None
    assert "will be added" in evidence_adapters.timestamp_status(row)
    assert evidence_service.add_missing_timestamps(db) == {"added": 0}
    stamp = trusted_time.TrustedTime(TOKEN, utcnow(), "Test authority")
    monkeypatch.setattr(trusted_time, "request", lambda url, digest: stamp)
    assert evidence_service.add_missing_timestamps(db) == {"added": 1}
    assert "Test authority" in evidence_adapters.timestamp_status(row)
    # This token belongs to another file, so opening the evidence must fail.
    with pytest.raises(ValueError, match="timestamp"):
        evidence_service.read_verified(db, row)
    assert row.integrity_failed


# Malware scanning


@pytest.fixture
def clamav(monkeypatch):
    """A small server that speaks ClamAV's INSTREAM protocol."""
    server = socket.create_server(("127.0.0.1", 0))
    server.settimeout(5)
    state = {"answer": b"stream: OK\0", "received": b""}

    def read(link, size):
        data = b""
        while len(data) < size:
            data += link.recv(size - len(data))
        return data

    def serve():
        while True:
            try:
                link, _ = server.accept()
            except OSError:
                return
            with link:
                assert read(link, 10) == b"zINSTREAM\0"
                state["received"] = b""
                while size := struct.unpack(">I", read(link, 4))[0]:
                    state["received"] += read(link, size)
                link.sendall(state["answer"])

    threading.Thread(target=serve, daemon=True).start()
    configure(monkeypatch, clamav_host="127.0.0.1", clamav_port=server.getsockname()[1])
    yield state
    server.close()


def test_scanner_answers_decide(http_client, clamav, monkeypatch):
    client, _ = http_client
    configure(monkeypatch, app_env="production")
    case = new_case(client)
    big = png(size=(3000, 200)) + b"\0" * 200_000
    clean = upload(client, "evidence/upload", case, big)
    assert clean.status_code == 201 and clamav["received"] == big
    assert clean.json()["malware_scan_status"].startswith("scanned")
    clamav["answer"] = b"stream: Eicar-Test-Signature FOUND\0"
    assert upload(client, "evidence/upload", case, png("red")).status_code == 400
    clamav["answer"] = b"INSTREAM size limit exceeded. ERROR\0"
    assert upload(client, "evidence/upload", case, png("red")).status_code == 503
    configure(monkeypatch, clamav_port=1)
    assert upload(client, "evidence/upload", case, png("red")).status_code == 503
    configure(monkeypatch, clamav_host="")
    # Outside development a file is never accepted unscanned.
    assert upload(client, "evidence/upload", case, png("red")).status_code == 503


# Resumable uploads


def send_parts(client, session, content, start=0):
    size = session["part_bytes"]
    for offset in range(start, len(content), size):
        answer = client.put(
            f"{API}/uploads/{session['upload_id']}?offset={offset}",
            content=content[offset : offset + size],
        )
        assert answer.status_code == 200, answer.text
    return answer.json()["received"]


def test_upload_continues_after_a_lost_connection(http_client, storage, monkeypatch):
    client, sessions = http_client
    monkeypatch.setattr(uploads, "PART_BYTES", 1000)
    case, other = new_case(client), new_case(client)
    content = png() + bytes(range(256)) * 12
    promise = {"size": len(content), "sha256": hashlib.sha256(content).hexdigest()}
    session = client.post(f"{API}/evidence/uploads", json={**case, **promise}).json()
    url = f"{API}/uploads/{session['upload_id']}"
    assert client.put(f"{url}?offset=0", content=content[:1000]).json() == {"received": 1000}
    # The answer was lost, so the app sends the same part again and learns where to continue.
    again = client.put(f"{url}?offset=0", content=content[:1000])
    assert again.status_code == 409 and again.json()["detail"] == {"received": 1000}
    assert client.put(f"{url}?offset=1000", content=b"x" * 1001).status_code == 413
    finish = {"approved": "true", "upload_id": session["upload_id"], "filename": "a.png"}
    finish["media_type"] = "image/png"
    early = client.post(f"{API}/evidence/upload", data={**case, **finish})
    assert early.status_code == 400
    resumed = client.post(f"{API}/evidence/uploads", json={**case, **promise}).json()
    assert resumed["upload_id"] == session["upload_id"] and resumed["received"] == 1000
    assert send_parts(client, session, content, 1000) == len(content)
    # Another case cannot take the file, even with its upload ID.
    assert client.post(f"{API}/evidence/upload", data={**other, **finish}).status_code == 404
    assert not any(content[:40] in path.read_bytes() for path in storage.iterdir())
    done = client.post(f"{API}/evidence/upload", data={**case, **finish})
    assert done.status_code == 201 and done.json()["sha256"] == promise["sha256"]
    with sessions() as db:
        assert db.scalar(select(UploadSession)) is None
        kept = {db.scalar(select(Evidence)).storage_key, db.scalar(select(Evidence)).derivative_storage_key}
    assert {path.name for path in storage.iterdir()} == kept


def test_changed_or_abandoned_uploads_leave_nothing(http_client, storage):
    client, sessions = http_client
    case = new_case(client)
    content = png()
    promise = {"size": len(content), "sha256": "a" * 64}
    session = client.post(f"{API}/evidence/uploads", json={**case, **promise}).json()
    send_parts(client, session, content)
    data = {**case, "approved": "true", "upload_id": session["upload_id"], "media_type": "image/png"}
    assert client.post(f"{API}/evidence/upload", data=data).status_code == 400
    assert list(storage.iterdir()) == []
    for number in range(3):
        promise["sha256"] = str(number) * 64
        session = client.post(f"{API}/evidence/uploads", json={**case, **promise}).json()
        send_parts(client, session, content)
    promise["sha256"] = "9" * 64
    assert client.post(f"{API}/evidence/uploads", json={**case, **promise}).status_code == 429
    with sessions() as db:
        for row in db.scalars(select(UploadSession)):
            row.expires_at = utcnow() - timedelta(minutes=1)
        db.commit()
        assert uploads.remove_expired(db) == {"removed": 3}
    assert list(storage.iterdir()) == []
    promise["size"] = 101 * 1024 * 1024
    assert client.post(f"{API}/evidence/uploads", json={**case, **promise}).status_code == 413


def test_refused_file_does_not_block_later_uploads(http_client, storage):
    client, _ = http_client
    case = new_case(client)
    for number in range(4):
        content = b"not a picture " + bytes([number]) * 50
        promise = {"size": len(content), "sha256": hashlib.sha256(content).hexdigest()}
        session = client.post(f"{API}/evidence/uploads", json={**case, **promise})
        assert session.status_code == 201, session.text
        send_parts(client, session.json(), content)
        data = {
            **case,
            "approved": "true",
            "upload_id": session.json()["upload_id"],
            "media_type": "image/png",
        }
        assert client.post(f"{API}/evidence/upload", data=data).status_code == 400
        assert list(storage.iterdir()) == []


# Vault


def new_vault(client) -> dict:
    answer = client.post(f"{API}/vault", headers={"X-Device-ID": "a-device-of-sixteen"})
    assert answer.status_code == 201
    return {key: answer.json()[key] for key in ("vault_code", "passphrase")}


def test_vault_is_private_until_reported(http_client, storage):
    client, sessions = http_client
    vault, stranger = new_vault(client), new_vault(client)
    first = upload(client, "vault/upload", vault, png("red")).json()
    second = upload(client, "vault/upload", vault, png("blue")).json()
    assert upload(client, "vault/upload", vault, png("red")).json()["duplicate"]
    assert len(client.post(f"{API}/vault/open", json=vault).json()["items"]) == 2
    assert client.post(f"{API}/vault/{first['evidence_id']}/preview", json=stranger).status_code == 404
    shown = client.post(f"{API}/vault/{first['evidence_id']}/download", json=vault)
    assert shown.content == png("red")

    case = new_case(client)
    evidence = f"{API}/evidence/{first['evidence_id']}"
    assert client.post(f"{evidence}/download", json=case).status_code == 404
    move = {
        **vault,
        "complaint_id": case["complaint_id"],
        "case_passphrase": case["passphrase"],
        "evidence_ids": [first["evidence_id"]],
    }
    assert client.post(f"{API}/vault/report", json={**move, **stranger}).status_code == 404
    assert client.post(f"{API}/vault/report", json=move).json() == {"moved": 1}
    assert client.post(f"{API}/vault/report", json=move).json() == {"moved": 0}
    assert client.post(f"{evidence}/download", json=case).content == png("red")
    # Reported evidence can no longer be deleted; the rest of the vault can.
    assert client.post(f"{API}/vault/{first['evidence_id']}/delete", json=vault).status_code == 404
    assert client.post(f"{API}/vault/{second['evidence_id']}/delete", json=vault).status_code == 204
    assert client.post(f"{API}/vault/delete", json=vault).status_code == 204
    assert client.post(f"{API}/vault/open", json=vault).status_code == 401
    assert client.post(f"{evidence}/download", json=case).status_code == 200
    assert len(list(storage.iterdir())) == 2
    with sessions() as db:
        assert verify_chain(db)


def test_vault_limits_and_lockout(http_client, monkeypatch):
    client, sessions = http_client
    vault = new_vault(client)
    monkeypatch.setattr("app.services.vault.MAX_BYTES", 10)
    assert upload(client, "vault/upload", vault, png()).status_code == 400
    wrong = {**vault, "passphrase": "one two three four five six"}
    for _ in range(5):
        assert client.post(f"{API}/vault/open", json=wrong).status_code == 401
    assert client.post(f"{API}/vault/open", json=vault).status_code == 401
    with sessions() as db:
        db.scalar(select(Vault)).locked_until = None
        db.commit()
    assert client.post(f"{API}/vault/open", json=vault).status_code == 200
    configure(monkeypatch, reports_per_device_per_day=1)
    new_vault(client)
    again = client.post(f"{API}/vault", headers={"X-Device-ID": "a-device-of-sixteen"})
    assert again.status_code == 429


# Pictures


def test_explicit_picture_raises_the_case(db, monkeypatch):
    case, _ = create_anonymous(db, "Online trouble", CALM, True)
    monkeypatch.setattr(evidence_service, "request_nudity_score", lambda image: 0.02)
    safe = evidence_service.seal(db, case, "a.png", "image/png", png(), True)
    assert not evidence_service.possibly_explicit(safe) and case.severity == "Low"
    monkeypatch.setattr(evidence_service, "request_nudity_score", lambda image: 0.97)
    row = evidence_service.seal(db, case, "b.png", "image/png", png("red"), True)
    assert evidence_service.possibly_explicit(row) and case.severity == "Critical"


def test_nudity_service_answers_are_checked(db, monkeypatch):
    from app.services import forensic_models

    assert forensic_models.request_nudity_score(png()) is None
    configure(monkeypatch, ml_service_url="http://models.test")
    answers = [
        ({"status": "completed", "score": 0.8}, 0.8),
        ({"status": "completed", "score": 8}, None),
        ({"status": "not_available"}, None),
        (["junk"], None),
    ]
    for body, expected in answers:
        reply = httpx.Response(200, json=body, request=httpx.Request("POST", "http://models.test"))
        monkeypatch.setattr(forensic_models.httpx, "post", lambda *a, reply=reply, **k: reply)
        assert forensic_models.request_nudity_score(png()) == expected


def test_report_pack_shows_pictures_and_tokens(db, monkeypatch):
    from app.models import ComplaintDraft
    from app.services.report_pack import build_report_pack

    case, _ = create_anonymous(db, "Online trouble", CALM, True)
    db.add(
        ComplaintDraft(
            case_id=case.id,
            version=1,
            text_bn="আমার বিরুদ্ধে অনলাইনে হয়রানি হচ্ছে।",
            text_en="I am being harassed online.",
            approved_at=utcnow(),
        )
    )
    db.commit()
    picture = Image.effect_noise((600, 400), 90).convert("RGB")
    output = BytesIO()
    picture.save(output, "PNG")
    row = evidence_service.seal(db, case, "a.png", "image/png", output.getvalue(), True)
    row.trusted_timestamp_token = b"token"
    row.trusted_timestamp_at = utcnow()
    row.trusted_timestamp_reference = "Test authority"
    db.commit()
    monkeypatch.setattr(trusted_time, "verify", lambda *_: None)

    def detail(uncover):
        content = build_report_pack(db, case, uncover_pictures=uncover)
        pdf = pymupdf.open(stream=content)
        text = "".join(page.get_text() for page in pdf)
        assert "Test authority" in text and "সনদ" in text
        assert pdf.embfile_get(f"{row.id}.tst") == b"token"
        images = [item for page in pdf for item in page.get_images()]
        assert len(images) == 1
        shown = Image.open(BytesIO(pdf.extract_image(images[0][0])["image"])).convert("L")
        low, high = shown.resize((60, 40), Image.Resampling.NEAREST).getextrema()
        return high - low, "Covered" in text

    # Not checked for nudity, so it is covered unless the reporter chooses to show it.
    spread, covered = detail(False)
    assert covered and spread < 60
    spread, covered = detail(True)
    assert not covered and spread > 100


def test_camera_details_reach_the_reporter_and_staff_view(http_client, monkeypatch):
    client, sessions = http_client
    case = new_case(client)
    details = {
        "captured_at": "2026-12-24T10:00:00+06:00",
        "latitude": 23.7808,
        "longitude": 90.4161,
        "accuracy_metres": 12,
        "location": "recorded",
        "device": "Test phone",
        "system": "Android 16",
    }
    sent = upload(client, "evidence/upload", case, png(), camera=json.dumps(details))
    assert sent.json()["camera"] == details
    with sessions() as db:
        assert b"23.78" not in db.scalar(select(Evidence)).capture_details_encrypted
    bad = upload(client, "evidence/upload", case, png("red"), camera='{"latitude": 900}')
    assert bad.status_code == 422
    with sessions() as db:
        admin, _ = create_staff(db, "a@example.test", "long secure password", "administrator")
        modules.switch(db, "verified_camera", False, admin)
    off = upload(client, "evidence/upload", case, png("red"), camera=json.dumps(details))
    assert off.status_code == 403


# Messages and codes


def test_code_goes_out_by_sms_and_is_not_shown(http_client, monkeypatch):
    client, _ = http_client
    configure(
        monkeypatch,
        sms_url="http://sms.test/send",
        sms_body='{"key": "k", "to": "{phone}", "messages": [{"text": "{text}"}]}',
        sms_headers='{"X-Key": "secret"}',
    )
    sent = []

    def post(url, **options):
        sent.append(options)
        return httpx.Response(200, request=httpx.Request("POST", url))

    monkeypatch.setattr(delivery.httpx, "post", post)
    case = new_case(client)
    start = client.post(f"{API}/cases/identity/otp/start", json={**case, "phone": "01712345678"})
    assert start.json()["development_code"] is None
    body = sent[0]["json"]
    assert body["to"] == "8801712345678" and sent[0]["headers"] == {"X-Key": "secret"}
    code = "".join(char for char in body["messages"][0]["text"].split("।")[0] if char.isascii() and char.isdigit())
    check = {**case, "challenge_id": start.json()["challenge_id"], "code": code}
    assert client.post(f"{API}/cases/identity/otp/verify", json=check).json() == {"verified": True}

    configure(monkeypatch, sms_body="to={phone}&msg={text}", sms_headers="")
    delivery.send_sms("+8801712345678", "a&b=c")
    assert sent[1]["data"] == {"to": "8801712345678", "msg": "a&b=c"}

    def refuse(url, **options):
        return httpx.Response(500, request=httpx.Request("POST", url))

    monkeypatch.setattr(delivery.httpx, "post", refuse)
    start = client.post(f"{API}/cases/identity/otp/start", json={**case, "phone": "01712345678"})
    assert start.status_code == 503


def test_codes_need_a_provider_outside_development(http_client, monkeypatch):
    client, _ = http_client
    case = new_case(client)
    configure(monkeypatch, app_env="production")
    start = client.post(f"{API}/cases/identity/otp/start", json={**case, "phone": "01712345678"})
    assert start.status_code == 503


def level_two(client, case):
    start = client.post(
        f"{API}/cases/identity/otp/start", json={**case, "phone": "01712345678"}
    ).json()
    done = {**case, "challenge_id": start["challenge_id"], "code": start["development_code"]}
    client.post(f"{API}/cases/identity/otp/verify", json=done)
    answer = client.post(f"{API}/cases/identity/upgrade", json={**done, "level": 2})
    assert answer.status_code == 200


def test_updates_go_out_only_when_asked_and_reveal_nothing(http_client, monkeypatch):
    client, sessions = http_client
    case = new_case(client)
    assert client.post(f"{API}/cases/updates", json=case).json()["allowed"] is False
    choices = {**case, "sms": True, "email": True}
    assert client.post(f"{API}/cases/updates/save", json=choices).status_code == 400
    level_two(client, case)
    assert client.post(f"{API}/cases/updates/save", json=choices).status_code == 400  # No email yet.
    start = client.post(
        f"{API}/cases/updates/email/start", json={**case, "email": "Me@Example.test"}
    ).json()
    wrong = {**case, "challenge_id": start["challenge_id"], "code": "000000"}
    if start["development_code"] != "000000":
        assert client.post(f"{API}/cases/updates/email/verify", json=wrong).status_code == 400
    right = {**wrong, "code": start["development_code"]}
    assert client.post(f"{API}/cases/updates/email/verify", json=right).json()["email"]
    assert client.post(f"{API}/cases/updates/email/verify", json=right).status_code == 400
    assert client.post(f"{API}/cases/updates/save", json=choices).json()["sms"]

    sent = []
    monkeypatch.setattr(delivery, "send_sms", lambda *a: sent.append(a))
    monkeypatch.setattr(delivery, "send_email", lambda *a: sent.append(a))
    with sessions() as db:
        row = db.scalar(select(Case))
        assert b"example" not in db.scalar(select(Identity)).email_encrypted
        send_message(db, row, "reviewer", None, "Tell me about the secret pictures")
        send_message(db, row, "reviewer", None, "And one more question")
        assert len(db.scalars(select(OutboundMessage)).all()) == 2  # One per channel, not per event.
        assert delivery.send_waiting(db) == {"sent": 2, "failed": 0}
        assert delivery.send_waiting(db) == {"sent": 0, "failed": 0}
        assert {item[0] for item in sent} == {"+8801712345678", "me@example.test"}
        assert not any("secret" in str(item) or "OBH-" in str(item) for item in sent)
        assert not any("bhijog" in str(item).lower() for item in sent)

        def broken(*_):
            raise delivery.DeliveryFailed("down")

        monkeypatch.setattr(delivery, "send_sms", broken)
        monkeypatch.setattr(delivery, "send_email", broken)
        send_message(db, row, "reviewer", None, "A third message")
        for _ in range(delivery.MAX_ATTEMPTS):
            assert delivery.send_waiting(db)["failed"] == 2
        assert delivery.send_waiting(db)["failed"] == 0


def test_email_uses_tls(monkeypatch):
    configure(monkeypatch, smtp_host="mail.test", smtp_from="a@mail.test", smtp_user="u")
    calls = []

    class Server:
        def __init__(self, *_, **__):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_):
            pass

        def __getattr__(self, name):
            return lambda *a: calls.append(name)

    monkeypatch.setattr(delivery.smtplib, "SMTP", Server)
    delivery.send_email("b@mail.test", "Subject", "বার্তা")
    assert calls == ["starttls", "login", "send_message"]


# Accounts


def sign_up(client, email) -> dict:
    answer = client.post(
        f"{API}/citizens/register", json={"email": email, "password": "a long password"}
    )
    return {"Authorization": f"Bearer {answer.json()['token']}"}


def verify_phone(client, headers, phone="01712345678"):
    start = client.post(f"{API}/citizens/phone/start", json={"phone": phone}, headers=headers).json()
    return client.post(
        f"{API}/citizens/phone/verify",
        json={"challenge_id": start["challenge_id"], "code": start["development_code"]},
        headers=headers,
    )


def test_one_account_for_each_phone(http_client):
    client, sessions = http_client
    first, second = sign_up(client, "a@example.test"), sign_up(client, "b@example.test")
    assert verify_phone(client, first).json() == {"phone_verified": True}
    assert verify_phone(client, first).status_code == 200
    refused = verify_phone(client, second)
    assert refused.status_code == 400 and "another account" in refused.json()["detail"]
    assert client.get(f"{API}/citizens/me", headers=second).json()["phone_verified"] is False
    with sessions() as db:
        user = db.scalar(select(CitizenUser).where(CitizenUser.email == "a@example.test"))
        assert len(user.phone_hmac) == 64


def test_national_id_is_off_unless_enabled(http_client, monkeypatch):
    client, _ = http_client
    configure(monkeypatch, national_id_enabled="false")
    headers = sign_up(client, "a@example.test")
    me = client.get(f"{API}/citizens/me", headers=headers).json()
    assert me["onboarding_required"] is False and me["national_id_enabled"] is False
    sent = client.post(
        f"{API}/citizens/onboarding/nid/extract", files={"file": ("a.png", png())}, headers=headers
    )
    assert sent.status_code == 403
    report = {"title": "Online trouble", "description": CALM, "targeted_person": True}
    assert client.post(f"{API}/citizens/cases", json=report, headers=headers).status_code == 201


# Optional modules


def test_guardian_reports_need_the_young_persons_knowledge(http_client):
    client, sessions = http_client
    base = {"title": "Online trouble", "description": CALM, "targeted_person": False}
    url = f"{API}/cases/anonymous"
    assert client.post(url, json={**base, "reporter_role": "guardian"}).status_code == 422
    school = {**base, "reporter_role": "institution", "minor_informed": True}
    assert client.post(url, json=school).status_code == 422
    case = new_case(client, **{**school, "institution_name": "Test School"})
    seen = client.post(f"{API}/cases/track", json=case).json()
    assert seen["severity"] == "Critical" and seen["institution_name"] == "Test School"
    with sessions() as db:
        admin, _ = create_staff(db, "a@example.test", "long secure password", "administrator")
        modules.switch(db, "guardian", False, admin)
    off = client.post(url, json={**school, "institution_name": "Test School"})
    assert off.status_code == 400


def test_module_switches(http_client):
    client, sessions = http_client
    with sessions() as db:
        db.add(AbuseCategory(slug="bribery", name_en="Bribery", name_bn="ঘুষ"))
        db.add(AbuseCategory(slug="threats", name_en="Threats", name_bn="হুমকি"))
        admin, _ = create_staff(db, "a@example.test", "long secure password", "administrator")
        db.commit()
        slugs = lambda: [i["slug"] for i in client.get(f"{API}/support/categories").json()["items"]]
        assert slugs() == ["threats"]
        report = {"title": "Bribe", "description": CALM, "targeted_person": True}
        report["abuse_type"] = "bribery"
        assert client.post(f"{API}/cases/anonymous", json=report).status_code == 400
        modules.switch(db, "anti_corruption", True, admin)
        assert slugs() == ["bribery", "threats"]
        assert client.post(f"{API}/cases/anonymous", json=report).status_code == 201
        modules.switch(db, "public_dashboard", False, admin)
        modules.switch(db, "vault", False, admin)
        with pytest.raises(ValueError, match="Unknown"):
            modules.switch(db, "nonsense", True, admin)
        assert verify_chain(db)
    assert client.get(f"{API}/public/statistics").status_code == 403
    assert client.post(f"{API}/vault").status_code == 403
    assert client.get(f"{API}/modules").json()["vault"] is False
    assert client.get(f"{API}/admin/modules").status_code == 401
    assert client.put(f"{API}/admin/modules/vault", json={"enabled": True}).status_code == 401


@pytest.fixture
def facebook(monkeypatch):
    """Stands in for Meta's API: one Page, one post, and comments the test chooses."""
    configure(
        monkeypatch,
        facebook_app_id="app",
        facebook_app_secret="app-secret",
        public_api_url="https://api.example.test",
    )
    state = {"comments": [], "hidden": [], "calls": [], "fail": False}

    def request(method, url, headers, timeout, params=None, data=None):
        state["calls"].append((method, url, headers, params or data))
        path = url.split("/", 4)[4]
        if state["fail"]:
            return httpx.Response(400, json={"error": {"message": "expired"}})
        if path == "oauth/access_token":
            return httpx.Response(200, json={"access_token": "user-token"})
        if path == "me/accounts":
            page = {"id": "77", "name": "My shop", "access_token": "page-token"}
            return httpx.Response(200, json={"data": [page]})
        if path == "77/feed":
            post = {"id": "77_1", "comments": {"data": state["comments"]}}
            return httpx.Response(200, json={"data": [{"id": "77_2"}, post]})
        state["hidden"].append((path, data["is_hidden"]))
        return httpx.Response(200, json={"success": True})

    monkeypatch.setattr(pages.httpx, "request", request)
    return state


def test_connect_your_page(http_client, facebook):
    client, sessions = http_client
    headers, other = sign_up(client, "a@example.test"), sign_up(client, "b@example.test")
    assert client.post(f"{API}/pages/connect", headers=headers).status_code == 403
    with sessions() as db:
        admin, _ = create_staff(db, "s@example.test", "long secure password", "administrator")
        modules.switch(db, "connect_page", True, admin)
    url = httpx.URL(client.post(f"{API}/pages/connect", headers=headers).json()["url"])
    assert url.host == "www.facebook.com" and "app-secret" not in str(url)
    state = url.params["state"]
    callback = f"{API}/pages/callback"
    assert client.get(callback, params={"code": "c", "state": state + "x"}).status_code == 400
    assert client.get(callback, params={"code": "c", "state": ""}).status_code == 400
    assert client.get(callback, params={"code": "c", "state": state}).status_code == 200
    assert not any("app-secret" in str(call[1]) for call in facebook["calls"])
    page = client.get(f"{API}/pages", headers=headers).json()["items"][0]
    assert page["name"] == "My shop"
    path = f"{API}/pages/{page['id']}"
    assert client.get(f"{path}/comments", headers=other).status_code == 404

    stamp = utcnow().strftime("%Y-%m-%dT%H:%M:%S+0000")
    facebook["comments"] = [
        {"id": "c1", "message": "I will kill you", "created_time": stamp},
        {"id": "c2", "message": "Beautiful shop, I love it", "created_time": stamp},
        {"id": "c3", "message": "Call us on 01712345678", "created_time": stamp},
        {"id": "c4", "created_time": stamp},
    ]
    assert client.post(f"{path}/scan", headers=headers).json()["found"] == 1
    assert client.post(f"{path}/scan", headers=headers).json()["found"] == 0
    comment = client.get(f"{path}/comments", headers=headers).json()["items"][0]
    assert comment["label"] == "threats" and not comment["hidden"]
    hidden = client.post(f"{path}/comments/{comment['id']}", json={"hidden": True}, headers=headers)
    assert hidden.json() == {"hidden": True} and facebook["hidden"] == [("c1", "true")]

    client.post(f"{path}/settings", json={"auto_hide": True}, headers=headers)
    facebook["comments"] = [
        {"id": f"d{n}", "message": "I will kill you", "created_time": stamp} for n in range(10)
    ]
    with sessions() as db:
        assert pages.scan_pages(db) == {"scanned": 1}
        assert len(facebook["hidden"]) == 11
        row = db.scalar(select(PageConnection))
        assert pages.view(row)["pile_on"]
        assert decrypt_identity(row.token_encrypted) == "page-token"
        facebook["fail"] = True
        assert pages.scan_pages(db) == {"scanned": 0}
        assert "Connect the Page again" in pages.view(row)["last_error"]
        row.token_encrypted = encrypt_identity("x")
    assert client.post(f"{path}/scan", headers=headers).status_code == 502
    assert client.post(f"{path}/disconnect", headers=headers).status_code == 204
    with sessions() as db:
        assert db.scalar(select(PageComment)) is None
