"""Behaviour the mobile backend adds on top of the endpoints it shares with the web API."""

from datetime import timedelta

import pytest
from sqlalchemy import select
from test_http import _case_id, _staff_headers

from app.core.config import settings
from app.core.security import totp_code, utcnow
from app.models import (
    AbuseCategory,
    Case,
    CaseFlag,
    ReportQuota,
    StaffUnit,
    StaffUser,
    SupportEntry,
    TrainingSample,
    UnitResponseTarget,
)
from app.services import automation, guidance, rule_based
from app.services.audit import verify_chain
from app.services.cases import create_anonymous
from app.services.drafts import approve_draft, generate_draft
from app.services.reporting import profile_key
from app.services.staff import create_staff
from app.services.workflow import review_case

API = "/api/v1"
REPORT = {
    "title": "Fake profile",
    "description": "Someone copied my photos and made a fake profile of me.",
    "targeted_person": True,
}


def report(client, headers=None, **extra):
    response = client.post(f"{API}/cases/anonymous", json={**REPORT, **extra}, headers=headers)
    assert response.status_code == 201, response.text
    body = response.json()
    return {"complaint_id": body["complaint_id"], "passphrase": body["passphrase"]}


def category(sessions, slug="impersonation"):
    with sessions() as db:
        db.add(AbuseCategory(slug=slug, name_en=slug, name_bn=slug))
        db.commit()


@pytest.fixture
def pilot(http_client, monkeypatch):
    """A unit with two officers and a supervisor, and one routed case."""
    client, sessions = http_client
    monkeypatch.setenv("POLICE_PILOT_ENABLED", "true")
    settings.cache_clear()
    people = {}
    for name in ("officer", "second", "supervisor"):
        role = "supervisor" if name == "supervisor" else "officer"
        people[name] = _staff_headers(client, sessions, f"{name}@example.test", role)
    credentials = report(client, abuser_profile_url="https://facebook.com/abuser")
    case_id = _case_id(sessions, credentials["complaint_id"])
    with sessions() as db:
        unit = db.scalar(select(StaffUnit).limit(1))
        if unit is None:
            unit = StaffUnit(name="Pilot unit")
            db.add(unit)
            db.flush()
        unit.pilot_enabled = True
        for row in db.scalars(select(StaffUser)):
            row.unit_id = unit.id
        case = db.get(Case, case_id)
        case.status = "Sent to unit"
        case.privacy_level = 2
        case.routed_unit_id = unit.id
        case.unit_clock_started_at = utcnow()
        db.commit()
        ids = {row.email.split("@")[0]: row.id for row in db.scalars(select(StaffUser))}
        unit_id = unit.id
    return client, sessions, people, ids, case_id, unit_id, credentials


def test_report_details_are_stored_and_returned(http_client):
    client, sessions = http_client
    category(sessions)
    credentials = report(
        client,
        abuse_type="impersonation",
        platform="facebook",
        incident_url="https://facebook.com/post/1",
        abuser_profile_url="https://www.facebook.com/Someone/",
        district="Dhaka",
    )
    case = client.post(f"{API}/cases/track", json=credentials).json()
    assert case["abuse_type"] == "impersonation" and case["platform"] == "facebook"
    assert case["district"] == "Dhaka"
    for bad in (
        {"abuse_type": "not-a-type"},
        {"platform": "myspace"},
        {"incident_url": "javascript:alert(1)"},
    ):
        response = client.post(f"{API}/cases/anonymous", json={**REPORT, **bad})
        assert response.status_code in (400, 422), bad


def test_daily_limit_is_per_device_and_stores_no_identifier(http_client, monkeypatch):
    client, sessions = http_client
    monkeypatch.setenv("REPORTS_PER_DEVICE_PER_DAY", "2")
    settings.cache_clear()
    phone = {"X-Device-ID": "device-aaaaaaaaaaaaaaaa"}
    report(client, phone)
    report(client, phone)
    blocked = client.post(f"{API}/cases/anonymous", json=REPORT, headers=phone)
    assert blocked.status_code == 429
    report(client, {"X-Device-ID": "device-bbbbbbbbbbbbbbbb"})
    with sessions() as db:
        rows = db.scalars(select(ReportQuota)).all()
        assert sorted(row.count for row in rows) == [1, 2]
        assert all("device" not in row.device_key for row in rows)
        rows[0].day = "2000-01-01"
        db.commit()
    report(client, {"X-Device-ID": "device-cccccccccccccccc"})
    with sessions() as db:
        assert "2000-01-01" not in db.scalars(select(ReportQuota.day)).all()


def test_retry_returns_the_same_report_with_a_working_passphrase(http_client):
    client, sessions = http_client
    key = {"Idempotency-Key": "retry-key-0123456789"}
    first = report(client, key)
    second = report(client, key)
    assert first["complaint_id"] == second["complaint_id"]
    assert client.post(f"{API}/cases/track", json=second).status_code == 200
    assert client.post(f"{API}/cases/track", json=first).status_code == 401
    client.post(f"{API}/cases/severity/raise", json={**second, "severity": "High", "reason": "worse now"})
    assert client.post(f"{API}/cases/anonymous", json=REPORT, headers=key).status_code == 409
    assert client.post(f"{API}/cases/track", json=second).status_code == 200
    with sessions() as db:
        assert len(db.scalars(select(Case)).all()) == 1


def test_account_without_national_id_can_report(http_client, monkeypatch):
    client, sessions = http_client
    monkeypatch.setenv("REQUIRE_IDENTITY_VERIFICATION", "false")
    settings.cache_clear()
    account = {"email": "person@example.test", "password": "a long enough password"}
    session = client.post(f"{API}/citizens/register", json=account).json()
    assert session["onboarding_required"] is False and session["identity_verified"] is False
    headers = {"Authorization": f"Bearer {session['token']}"}
    created = client.post(f"{API}/citizens/cases", json=REPORT, headers=headers)
    assert created.status_code == 201
    with sessions() as db:
        case = db.scalar(select(Case))
        assert case.privacy_level == 1 and case.citizen_id is not None
    monkeypatch.setenv("REQUIRE_IDENTITY_VERIFICATION", "true")
    settings.cache_clear()
    assert client.post(f"{API}/citizens/cases", json=REPORT, headers=headers).status_code == 403


def test_witness_invitation_without_an_account(http_client):
    client, _sessions = http_client
    credentials = report(client)
    invited = client.post(
        f"{API}/cases/witnesses", json={**credentials, "label": "Classmate", "relationship": "Friend"}
    )
    assert invited.status_code == 201
    token = invited.json()["witness_token"]
    assert client.post(f"{API}/witness/invitation", json={"token": token}).status_code == 200
    listed = client.post(f"{API}/cases/witnesses/list", json=credentials).json()["items"]
    assert len(listed) == 1 and "statement" not in listed[0]
    path = f"{API}/cases/witnesses/{listed[0]['id']}/cancel"
    other = report(client)
    assert client.post(path, json=other).status_code == 404
    assert client.post(path, json={**credentials, "passphrase": "wrong"}).status_code in (401, 422)
    assert client.post(path, json=credentials).json()["status"] == "cancelled"


def test_next_steps_put_safety_first(http_client):
    client, sessions = http_client
    with sessions() as db:
        for code in ("999", "109", "stopncii", "takeitdown", "pcsw"):
            db.add(
                SupportEntry(
                    code=code,
                    name_en=code,
                    name_bn=code,
                    phone=code if code.isdigit() else None,
                    source_url="https://example.test",
                    last_verified_at=utcnow(),
                )
            )
        db.commit()
    calm = client.post(f"{API}/cases/next-steps", json=report(client)).json()
    assert calm["critical"] is False and calm["safety_plan"] == []
    minor = report(client, safety_signals=["intimate_image", "under_18", "self_harm"])
    steps = client.post(f"{API}/cases/next-steps", json=minor).json()
    codes = [item["code"] for item in steps["channels"]]
    assert steps["critical"] and steps["safety_plan"] and steps["self_harm_support"]
    assert codes[:2] == ["999", "109"] and "takeitdown" in codes
    assert "stopncii" not in codes  # Adults only.


def test_information_request_is_answered_by_the_next_message(http_client):
    client, sessions = http_client
    reviewer = _staff_headers(client, sessions, "reviewer@example.test", "reviewer")
    credentials = report(client)
    case_id = _case_id(sessions, credentials["complaint_id"])
    asked = client.post(
        f"{API}/review/cases/{case_id}/request-info",
        json={"question": "When did this start?"},
        headers=reviewer,
    )
    assert asked.status_code == 201
    steps = client.post(f"{API}/cases/next-steps", json=credentials).json()
    assert [item["question"] for item in steps["questions"]] == ["When did this start?"]
    client.post(f"{API}/cases/messages", json={**credentials, "body": "Last week"})
    assert client.post(f"{API}/cases/next-steps", json=credentials).json()["questions"] == []
    items = client.get(f"{API}/review/cases/{case_id}/info-requests", headers=reviewer).json()["items"]
    assert items[0]["answered_at"]


def test_related_cases_and_merge(http_client):
    client, sessions = http_client
    reviewer = _staff_headers(client, sessions, "reviewer@example.test", "reviewer")
    main = report(client, abuser_profile_url="https://facebook.com/Same.Person")
    copy = report(client, abuser_profile_url="https://m.facebook.com/same.person/?ref=x")
    report(client, abuser_profile_url="https://facebook.com/other")
    main_id = _case_id(sessions, main["complaint_id"])
    copy_id = _case_id(sessions, copy["complaint_id"])
    related = client.get(f"{API}/review/cases/{main_id}/related", headers=reviewer).json()
    assert [item["complaint_id"] for item in related["items"]] == [copy["complaint_id"]]
    body = {"primary_complaint_id": main["complaint_id"].lower(), "reason": "Same incident"}
    merge = f"{API}/review/cases/{copy_id}/merge"
    assert client.post(merge, json=body).status_code == 401
    assert client.post(merge, json=body, headers=reviewer).status_code == 200
    assert client.post(merge, json=body, headers=reviewer).status_code == 400
    back = {"primary_complaint_id": copy["complaint_id"], "reason": "Circular merge"}
    assert (
        client.post(f"{API}/review/cases/{main_id}/merge", json=back, headers=reviewer).status_code
        == 400
    )
    tracked = client.post(f"{API}/cases/track", json=copy)
    assert tracked.json()["status"] == "Closed"
    assert main["complaint_id"] not in tracked.text  # The other reporter stays private.
    reopened = client.post(f"{API}/cases/reopen", json={**copy, "reason": "please reopen"})
    assert reopened.status_code == 400


def test_facebook_numeric_profiles_stay_apart(db):
    base = "https://facebook.com/profile.php?id="
    assert profile_key(base + "1") != profile_key(base + "2")
    assert profile_key("https://facebook.com/a.b") == profile_key("https://m.facebook.com/A.B/?r=1")


def test_misuse_flag_is_hidden_from_the_reporter(http_client):
    client, sessions = http_client
    reviewer = _staff_headers(client, sessions, "reviewer@example.test", "reviewer")
    credentials = report(client)
    case_id = _case_id(sessions, credentials["complaint_id"])
    flag = {"kind": "suspected_misuse", "reason": "The account does not match."}
    path = f"{API}/review/cases/{case_id}/flags"
    assert client.post(path, json=flag, headers=reviewer).status_code == 201
    assert len(client.get(path, headers=reviewer).json()["items"]) == 1
    for shown in ("track", "next-steps", "notifications"):
        text = client.post(f"{API}/cases/{shown}", json=credentials).text
        assert "does not match" not in text and "suspected_misuse" not in text


def test_police_case_flow(pilot):
    client, sessions, people, _ids, case_id, _, credentials = pilot
    path = f"{API}/police/cases/{case_id}"
    before = client.get(path, headers=people["officer"]).json()
    assert before["case"] is None  # Nobody reads the account before claiming.
    assert client.get(f"{path}/messages", headers=people["officer"]).status_code == 403
    assert client.post(f"{path}/claim", headers=people["officer"]).status_code == 200
    detail = client.get(path, headers=people["officer"]).json()
    assert detail["case"]["description"] == REPORT["description"]
    assert client.get(path, headers=people["second"]).json()["case"] is None
    sent = client.post(f"{path}/messages", json={"body": "We have started."}, headers=people["officer"])
    assert sent.status_code == 201
    chat = client.post(f"{API}/cases/messages/list", json=credentials).json()["items"]
    assert chat[0]["body"] == "We have started."

    def act(status, **extra):
        return client.post(
            f"{path}/action",
            json={"status": status, "reason": "Recorded step", **extra},
            headers=people["officer"],
        )

    assert act("Investigation started").status_code == 200
    assert act("Platform request sent").status_code == 200
    assert act("Action taken", external_reference="GD 123").status_code == 200
    assert act("Closed").status_code == 400
    assert act("Closed", reason_code="made-up").status_code == 400
    assert act("Closed", reason_code="insufficient_evidence").status_code == 200
    with sessions() as db:
        case = db.get(Case, case_id)
        assert case.external_reference == "GD 123" and case.resolution_code == "insufficient_evidence"
        assert db.scalar(select(CaseFlag.kind)) == "closed_without_action"
        assert verify_chain(db)
    assert client.post(f"{API}/cases/reopen", json={**credentials, "reason": "Still happening"}).status_code == 200
    with sessions() as db:
        case = db.get(Case, case_id)
        assert case.assigned_staff_id is None and case.routed_unit_id is None


def test_reassignment_ends_identity_consent(pilot):
    client, _, people, ids, case_id, _, credentials = pilot
    path = f"{API}/police/cases/{case_id}"
    move = {"staff_id": ids["second"], "reason": "On leave"}
    assert client.post(f"{path}/reassign", json=move, headers=people["supervisor"]).status_code == 400
    client.post(f"{path}/claim", headers=people["officer"])
    consent = client.post(
        f"{API}/cases/consent/grant",
        json={
            **credentials,
            "recipient_staff_id": ids["officer"],
            "purpose": "Contact me about the case",
            "fields": "phone",
        },
    )
    assert consent.status_code in (200, 201), consent.text
    assert client.post(f"{path}/reassign", json=move, headers=people["officer"]).status_code == 403
    assert client.post(f"{path}/reassign", json=move, headers=people["supervisor"]).status_code == 200
    consents = client.post(f"{API}/cases/consent/list", json=credentials).json()["items"]
    assert consents[0]["revoked"] is True
    assert client.get(path, headers=people["officer"]).json()["case"] is None
    assert client.get(path, headers=people["second"]).json()["case"]
    officers = client.get(f"{API}/police/officers", headers=people["supervisor"]).json()["items"]
    assert len(officers) == 3
    assert client.get(f"{API}/police/officers", headers=people["officer"]).status_code == 403


def test_other_unit_cannot_open_the_case(pilot):
    client, sessions, people, ids, case_id, _, _ = pilot
    with sessions() as db:
        other = StaffUnit(name="Other unit", pilot_enabled=True)
        db.add(other)
        db.flush()
        db.get(StaffUser, ids["second"]).unit_id = other.id
        db.commit()
    path = f"{API}/police/cases/{case_id}"
    assert client.get(path, headers=people["second"]).status_code == 404


def test_unclaimed_cases_escalate_twice_then_stop(pilot):
    client, sessions, people, ids, case_id, _, _ = pilot
    with sessions() as db:
        db.add(UnitResponseTarget(severity="Low", minutes=60, updated_by_staff_id=ids["officer"]))
        case = db.get(Case, case_id)
        case.severity = "Low"
        case.unit_clock_started_at = utcnow() - timedelta(minutes=70)
        db.commit()
        assert automation.run_unit_escalations(db)["newly_escalated"] == 1
        assert automation.run_unit_escalations(db)["newly_escalated"] == 0
    row = client.get(f"{API}/police/queue", headers=people["officer"]).json()["items"][0]
    assert row["claim_overdue"] and row["escalation_level"] == 1
    with sessions() as db:
        later = utcnow() + timedelta(minutes=60)
        with pytest.MonkeyPatch.context() as patch:
            patch.setattr(automation, "utcnow", lambda: later)
            assert automation.run_unit_escalations(db)["newly_escalated"] == 1
            assert automation.run_unit_escalations(db)["newly_escalated"] == 0
        assert verify_chain(db)
    client.post(f"{API}/police/cases/{case_id}/claim", headers=people["officer"])
    row = client.get(f"{API}/police/queue", headers=people["officer"]).json()["items"][0]
    assert row["claim_due_at"] is None and row["escalation_level"] == 0


def test_retention_skips_held_and_recent_cases(db):
    old = utcnow() - timedelta(days=800)
    cases = [create_anonymous(db, "Old case", "A case that was closed long ago.", True)[0] for _ in range(3)]
    for case in cases:
        case.status = "Closed"
        case.closed_at = old
    cases[1].legal_hold = True
    cases[2].closed_at = utcnow()
    db.commit()
    assert automation.run_retention(db) == {"archived": 1}
    assert automation.run_retention(db) == {"archived": 0}
    assert [bool(case.archived_at) for case in cases] == [True, False, False]


def test_admin_tools_are_closed_to_other_roles(http_client):
    client, sessions = http_client
    reviewer = _staff_headers(client, sessions, "reviewer@example.test", "reviewer")
    paths = [
        "categories", "severity-rules", "legal-rules", "support", "cases/ready-to-route",
        "unit-response-targets", "unit-escalations", "retention", "audit/verify", "statistics",
    ]
    admin = _staff_headers(client, sessions, "admin@example.test", "administrator")
    for path in paths:
        assert client.get(f"{API}/admin/{path}").status_code == 401, path
        assert client.get(f"{API}/admin/{path}", headers=reviewer).status_code == 403, path
        assert client.get(f"{API}/admin/{path}", headers=admin).status_code == 200, path
    for path in ("unit-escalations/run", "retention/run"):
        assert client.post(f"{API}/admin/{path}", headers=reviewer).status_code == 403
        assert client.post(f"{API}/admin/{path}", headers=admin).status_code == 200


def test_staff_account_management(http_client):
    client, sessions = http_client
    admin = _staff_headers(client, sessions, "admin@example.test", "administrator")
    reviewer = _staff_headers(client, sessions, "reviewer@example.test", "reviewer")
    with sessions() as db:
        ids = {row.email.split("@")[0]: row.id for row in db.scalars(select(StaffUser))}
    path = f"{API}/admin/staff/{ids['reviewer']}"
    assert client.put(path, json={"active": True, "role": "officer"}, headers=admin).status_code == 400
    own = f"{API}/admin/staff/{ids['admin']}"
    assert client.put(own, json={"active": False, "role": "reviewer"}, headers=admin).status_code == 400
    assert client.put(path, json={"active": False, "role": "reviewer"}, headers=admin).status_code == 200
    assert client.get(f"{API}/staff/me", headers=reviewer).status_code == 401
    client.put(path, json={"active": True, "role": "volunteer"}, headers=admin)
    reset = client.post(f"{path}/reset", json={"password": "another long password"}, headers=admin)
    secret = reset.json()["totp_setup_secret_once"]
    login = client.post(
        f"{API}/staff/login",
        json={
            "email": "reviewer@example.test",
            "password": "another long password",
            "totp_code": totp_code(secret),
        },
    )
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['token']}"}
    change = {
        "current_password": "wrong password",
        "new_password": "a third long password",
        "totp_code": totp_code(secret),
    }
    assert client.post(f"{API}/staff/password", json=change, headers=headers).status_code == 400
    change["current_password"] = "another long password"
    assert client.post(f"{API}/staff/password", json=change, headers=headers).status_code == 200
    assert client.get(f"{API}/staff/me", headers=headers).status_code == 401


def test_volunteer_sends_support_but_sees_nothing(http_client):
    client, sessions = http_client
    volunteer = _staff_headers(client, sessions, "helper@example.test", "volunteer")
    reviewer = _staff_headers(client, sessions, "reviewer@example.test", "reviewer")
    credentials = report(client)
    body = {"complaint_id": credentials["complaint_id"], "body": "We are here for you."}
    assert client.post(f"{API}/volunteer/messages", json=body, headers=reviewer).status_code == 403
    sent = client.post(f"{API}/volunteer/messages", json=body, headers=volunteer)
    assert sent.status_code == 201 and sent.json() == {"sent": True}
    chat = client.post(f"{API}/cases/messages/list", json=credentials).json()["items"]
    assert chat[0]["sender_role"] == "volunteer"
    case_id = _case_id(sessions, credentials["complaint_id"])
    for path in (f"review/cases/{case_id}", "review/queue", "police/queue", "admin/audit"):
        assert client.get(f"{API}/{path}", headers=volunteer).status_code == 403
    missing = {**body, "complaint_id": "OH-DOES-NOT-EXIST"}
    assert client.post(f"{API}/volunteer/messages", json=missing, headers=volunteer).status_code == 404


def test_training_data_needs_consent_and_is_redacted(db):
    reviewer, _ = create_staff(db, "reviewer@example.test", "long secure password", "reviewer")
    db.add(AbuseCategory(slug="threats", name_en="Threats", name_bn="হুমকি"))
    db.commit()
    from app.services.training import set_training_consent

    text = "He posted my number 01712345678 and mail me@example.com and said he will find me."
    silent, _ = create_anonymous(db, "No consent", text, True)
    review_case(db, silent, reviewer, "High", "threats", "Clear threat")
    assert db.scalar(select(TrainingSample)) is None
    case, _ = create_anonymous(db, "With consent", text, True)
    set_training_consent(db, case, True)
    review_case(db, case, reviewer, "High", "threats", "Clear threat")
    sample = db.scalar(select(TrainingSample))
    assert sample.label == "threats"
    assert "0171" not in sample.text_redacted and "example.com" not in sample.text_redacted
    set_training_consent(db, case, False)
    assert db.scalar(select(TrainingSample)) is None
    set_training_consent(db, silent, True)  # Consent given after the review also counts.
    assert db.scalar(select(TrainingSample.case_id)) == silent.id


@pytest.mark.parametrize(
    ("text", "label"),
    [
        ("I will kill you tomorrow", "threats"),
        ("তোকে মেরে ফেলব", "threats"),
        ("tore mere felbo", "threats"),
        ("Send money or I will leak your private photos", "sextortion"),
        ("আমার নামে ভুয়া আইডি খুলেছে", "impersonation"),
        ("someone hacked my account", "hacking"),
        ("টাকা চাইছে, নাহলে ছবি ছড়াবে", "sextortion"),
        ("taka dao na hole chobi viral kore dibo", "sextortion"),
        ("go kill yourself", "self_harm_incitement"),
        ("call her at ০১৭১২৩৪৫৬৭৮", "doxxing"),
    ],
)
def test_text_rules_find_clear_abuse(text, label):
    assert label in {item.label for item in rule_based.analyze(text, "test").suggestions}


@pytest.mark.parametrize(
    "text",
    [
        "Happy birthday! See you at the party tomorrow.",
        "আজকে আবহাওয়া খুব সুন্দর, চলো ঘুরতে যাই",
        "I will pay for lunch and post the photos later.",
        "Please send me the class notes when you are free.",
    ],
)
def test_text_rules_leave_everyday_text_alone(text):
    result = rule_based.analyze(text, "test")
    assert result.suggestions == [] and "possible_self_harm" not in result.signals


def test_text_check_stores_nothing_and_offers_support(http_client):
    client, sessions = http_client
    result = client.post(f"{API}/analysis/text", json={"text": "আমি আর বাঁচতে চাই না"}).json()
    assert result["possible_self_harm"] and result["self_harm_support"]["bn"]
    assert result["needs_confirmation"] is True
    with sessions() as db:
        assert db.scalar(select(Case)) is None


def test_public_information_and_small_groups_hidden(http_client):
    client, _sessions = http_client
    for path in ("privacy-levels", "guides", "categories"):
        assert client.get(f"{API}/support/{path}").status_code == 200
    assert client.get(f"{API}/support/rights").json()["disclaimer"]["en"]
    assert client.get(f"{API}/support/account-recovery").json()["steps"]
    for _ in range(4):
        report(client, district="Sylhet")
    hidden = client.get(f"{API}/public/statistics").json()
    assert hidden["total"] is None and hidden["by_district"] == {}
    report(client, district="Sylhet")
    report(client, district="Khulna")
    shown = client.get(f"{API}/public/statistics").json()
    assert shown["by_district"] == {"Sylhet": 5}


def test_directory_filters_keep_nationwide_contacts(http_client):
    client, sessions = http_client
    with sessions() as db:
        for code, district, kind in (("999", None, "emergency"), ("dhk", "Dhaka", "legal"), ("syl", "Sylhet", "legal")):
            db.add(
                SupportEntry(
                    code=code, name_en=code, name_bn=code, source_url="https://example.test",
                    last_verified_at=utcnow(), district=district, kind=kind,
                )
            )
        db.commit()
    items = client.get(f"{API}/support/directory?district=dhaka").json()["items"]
    assert [item["code"] for item in items] == ["999", "dhk"]
    items = client.get(f"{API}/support/directory?kind=legal").json()["items"]
    assert [item["code"] for item in items] == ["dhk", "syl"]


def test_representative_needs_recorded_authorisation(db):
    from app.core.security import encrypt_identity
    from app.models import Identity

    reviewer, _ = create_staff(db, "reviewer@example.test", "long secure password", "reviewer")
    case, _ = create_anonymous(db, "For my sister", "My sister is receiving these messages.", False)
    review_case(db, case, reviewer, "High", None, "Reviewed the account")
    draft = generate_draft(db, case, reviewer)
    with pytest.raises(ValueError, match="authorisation"):
        approve_draft(db, case, draft.text_bn, draft.text_en)
    db.add(
        Identity(
            case_id=case.id,
            phone_encrypted=encrypt_identity("01700000000"),
            phone_hmac="x",
            representative_encrypted=encrypt_identity("Brother, authorised in writing"),
        )
    )
    db.commit()
    assert approve_draft(db, case, draft.text_bn, draft.text_en).approved_at


def test_report_pack_contains_bangla(db):
    from io import BytesIO

    from pypdf import PdfReader

    from app.services.report_pack import build_report_pack

    reviewer, _ = create_staff(db, "reviewer@example.test", "long secure password", "reviewer")
    text = "আমার ছবি দিয়ে ভুয়া আইডি খোলা হয়েছে। " * 80
    case, _ = create_anonymous(db, "ভুয়া আইডি <b>", text, True)
    review_case(db, case, reviewer, "High", None, "Reviewed the account")
    draft = generate_draft(db, case, reviewer)
    approve_draft(db, case, draft.text_bn, draft.text_en)
    pages = PdfReader(BytesIO(build_report_pack(db, case))).pages
    fonts = {str(page["/Resources"]["/Font"][name].get_object()["/BaseFont"]) for page in pages for name in page["/Resources"].get("/Font", {})}
    assert len(pages) > 1
    assert any("Bengali" in font for font in fonts), fonts


def test_confirmed_type_replaces_the_reporters_choice(http_client):
    client, sessions = http_client
    for slug in ("impersonation", "threats"):
        category(sessions, slug)
    credentials = report(client, abuse_type="threats")
    case_id = _case_id(sessions, credentials["complaint_id"])
    headers = _staff_headers(client, sessions, "type@example.test", "reviewer")
    url = f"{API}/review/cases/{case_id}"
    assert client.get(url, headers=headers).json()["current_type"] == "threats"
    decision = {"severity": "High", "reason": "Fake account", "category_slug": "impersonation"}
    assert client.post(f"{url}/decision", headers=headers, json=decision).status_code == 200
    detail = client.get(url, headers=headers).json()
    assert (detail["abuse_type"], detail["current_type"]) == ("threats", "impersonation")
    tip = client.post(f"{API}/cases/next-steps", json=credentials).json()["tip"]
    assert tip == guidance.RIGHTS_TIPS["impersonation"]
