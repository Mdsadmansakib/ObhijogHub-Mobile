"""Staff can follow a draft from the moment it is written until a police unit gets the case."""

from sqlalchemy import select
from test_http import _case_id, _staff_headers
from test_mobile_features import API, report

from app.models import Notification


def alerts(sessions, case_id, role):
    with sessions() as db:
        return len(
            db.scalars(
                select(Notification).where(
                    Notification.case_id == case_id, Notification.recipient_role == role
                )
            ).all()
        )


def test_staff_follow_a_draft_until_it_can_be_sent(http_client, monkeypatch):
    client, sessions = http_client
    reviewer = _staff_headers(client, sessions, "reviewer@example.test", "reviewer")
    admin = _staff_headers(client, sessions, "admin@example.test", "administrator")
    officer = _staff_headers(client, sessions, "officer@example.test", "officer")
    case = report(client)
    login = {key: case[key] for key in ("complaint_id", "passphrase")}
    case_id = _case_id(sessions, case["complaint_id"])
    path = f"{API}/review/cases/{case_id}"

    def state():
        listed = client.get(f"{API}/review/drafts", headers=reviewer).json()
        assert listed["total"] == len(listed["items"])
        ready = client.get(f"{API}/admin/cases/ready-to-route", headers=admin).json()["items"]
        found = [item["state"] for item in listed["items"]]
        assert bool(ready) == (found == ["ready"])
        return found

    assert client.get(f"{API}/review/drafts", headers=officer).status_code == 403
    assert client.get(f"{path}/draft", headers=reviewer).json() == {"draft": None}
    client.post(
        f"{path}/decision", json={"severity": "High", "reason": "Reviewed it"}, headers=reviewer
    )
    assert state() == []
    assert client.post(f"{path}/draft", headers=reviewer).status_code == 200
    assert state() == ["waiting"]

    draft = client.post(f"{API}/cases/draft", json=login).json()
    before = alerts(sessions, case_id, "reviewer")
    approval = {
        **login,
        "text_bn": draft["text_bn"],
        "text_en": draft["text_en"] + "\nMy own correction.",
    }
    assert client.post(f"{API}/cases/draft/approve", json=approval).status_code == 200
    assert alerts(sessions, case_id, "reviewer") == before + 1
    assert state() == ["needs_phone"]
    seen = client.get(f"{path}/draft", headers=reviewer).json()["draft"]
    assert seen["approved_at"] and seen["text_en"].endswith("My own correction.")

    def verify_phone():
        code = client.post(
            f"{API}/cases/identity/otp/start", json={**login, "phone": "01712345678"}
        ).json()
        client.post(
            f"{API}/cases/identity/otp/verify",
            json={**login, "challenge_id": code["challenge_id"], "code": code["development_code"]},
        )
        return client.post(
            f"{API}/cases/identity/upgrade",
            json={**login, "challenge_id": code["challenge_id"], "level": 2},
        )

    assert verify_phone().status_code == 200
    assert alerts(sessions, case_id, "reviewer") == before + 2
    assert state() == ["ready"]

    # A newer draft replaces the approval, and the reporter is told.
    told = alerts(sessions, case_id, "victim")
    client.post(f"{path}/draft", headers=reviewer)
    assert state() == ["waiting"]
    assert alerts(sessions, case_id, "victim") == told + 1
