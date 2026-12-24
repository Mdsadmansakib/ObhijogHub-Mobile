"""Phone notifications and how long a sign-in lasts."""

from datetime import timedelta

from sqlalchemy import func, select

from app.core.config import settings
from app.core.security import totp_code, utcnow
from app.models import Case, CitizenSession, NotificationDevice, StaffSession
from app.services.staff import create_staff
from app.services.workflow import send_message

API = "/api/v1"
PASSWORD = "a long enough password"


def new_case(client) -> dict:
    answer = client.post(
        f"{API}/cases/anonymous",
        json={
            "title": "Online trouble",
            "description": "Somebody keeps writing comments under my pictures.",
            "targeted_person": True,
        },
    )
    return {key: answer.json()[key] for key in ("complaint_id", "passphrase")}


def reply(sessions, case):
    with sessions() as db:
        row = db.scalar(select(Case).where(Case.complaint_id == case["complaint_id"]))
        send_message(db, row, "reviewer", None, "We are looking at this now.")


def check(client, *codes):
    answer = client.post(f"{API}/notifications/phone/check", json={"codes": list(codes)})
    assert answer.status_code == 200, answer.text
    return answer.json()


def test_phone_learns_only_that_something_is_new(http_client):
    client, sessions = http_client
    case, other = new_case(client), new_case(client)
    path = f"{API}/cases/notifications/phone"
    assert client.post(path, json={**case, "passphrase": "wrong wrong wrong"}).status_code == 401
    code = client.post(path, json=case).json()["code"]
    second = client.post(path, json=other).json()["code"]
    assert check(client, code) == [{"active": True, "latest_at": None}]
    reply(sessions, case)
    news = check(client, second, code, "x" * 40)
    assert [item["active"] for item in news] == [True, True, False]
    assert [item["latest_at"] is not None for item in news] == [False, True, False]
    assert set(news[1]) == {"active", "latest_at"}
    # Read in the app, so there is nothing left to tell.
    assert client.post(f"{API}/cases/notifications/read", json=case).json()["marked_read"] == 1
    assert check(client, code)[0]["latest_at"] is None
    # The code itself is never stored, and it does not open the case.
    with sessions() as db:
        assert code not in db.scalars(select(NotificationDevice.token_hash)).all()
    assert client.post(f"{API}/cases/track", json={**case, "passphrase": code}).status_code == 401
    assert client.post(f"{API}/notifications/phone/off", json={"code": code}).status_code == 204
    assert check(client, code) == [{"active": False, "latest_at": None}]


def test_a_case_keeps_its_five_newest_phones(http_client):
    client, sessions = http_client
    case = new_case(client)
    codes = [
        client.post(f"{API}/cases/notifications/phone", json=case).json()["code"] for _ in range(7)
    ]
    assert [item["active"] for item in check(client, *codes)] == [False] * 2 + [True] * 5
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(NotificationDevice)) == 5


def staff_login(client, sessions, role):
    with sessions() as db:
        user, secret = create_staff(db, f"{role}@example.test", PASSWORD, role)
        email = user.email
    answer = client.post(
        f"{API}/staff/login",
        json={"email": email, "password": PASSWORD, "totp_code": totp_code(secret)},
    ).json()
    return answer, {"Authorization": f"Bearer {answer['token']}"}


def test_staff_hear_about_new_cases_for_their_role(http_client):
    client, sessions = http_client
    path = f"{API}/staff/notifications/latest"
    assert client.get(path).status_code == 401
    _, reviewer = staff_login(client, sessions, "reviewer")
    _, volunteer = staff_login(client, sessions, "volunteer")
    assert client.get(path, headers=reviewer).json()["latest_at"] is None
    new_case(client)
    assert client.get(path, headers=reviewer).json()["latest_at"]
    assert client.get(path, headers=volunteer).json()["latest_at"] is None


def test_sign_in_lasts_as_long_as_configured(http_client):
    client, sessions = http_client
    citizen = client.post(
        f"{API}/citizens/register", json={"email": "a@example.com", "password": PASSWORD}
    ).json()
    assert citizen["expires_in_seconds"] == settings().citizen_session_days * 86400 == 30 * 86400
    staff, headers = staff_login(client, sessions, "reviewer")
    assert staff["expires_in_seconds"] == settings().staff_session_hours * 3600 == 12 * 3600
    with sessions() as db:
        for model, length in (
            (CitizenSession, timedelta(days=30)),
            (StaffSession, timedelta(hours=12)),
        ):
            row = db.scalar(select(model))
            left = row.expires_at.replace(tzinfo=None) - utcnow().replace(tzinfo=None)
            assert timedelta() <= length - left < timedelta(minutes=1)
            row.expires_at = utcnow() - timedelta(seconds=1)
        db.commit()
    assert client.get(f"{API}/staff/me", headers=headers).status_code == 401
