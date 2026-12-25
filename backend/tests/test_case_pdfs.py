"""PDFs people keep, and what an officer can do with a case at the end."""

import pymupdf
import pytest
from sqlalchemy import select
from test_http import _case_id, _staff_headers
from test_mobile_features import API, pilot, report  # noqa: F401

from app.models import AuditLog, Case, CaseFlag, CaseNote, StaffUser
from app.services.case_pdf import access_card
from app.services.drafts import approve_draft, generate_draft
from app.services.workflow import review_case


def text_of(response) -> str:
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["cache-control"] == "no-store"
    with pymupdf.open(stream=response.content, filetype="pdf") as document:
        return " ".join(" ".join(page.get_text() for page in document).split())


def approved_draft(db, case_id, staff_id):
    case = db.get(Case, case_id)
    status, level = case.status, case.privacy_level
    case.status = "Submitted"
    review_case(db, case, db.get(StaffUser, staff_id), "High", None, "Reviewed it")
    draft = generate_draft(db, case, db.get(StaffUser, staff_id))
    approve_draft(db, case, draft.text_bn, draft.text_en)
    case.status, case.privacy_level = status, level
    db.commit()


def test_sign_in_details_can_be_kept_as_a_pdf(http_client):
    client, _ = http_client
    case = report(client)
    login = {key: case[key] for key in ("complaint_id", "passphrase")}
    text = text_of(client.post(f"{API}/cases/access-card", json=login))
    assert login["complaint_id"] in text and login["passphrase"] in text
    wrong = {**login, "passphrase": "wrong-wrong-wrong-wrong"}
    for path in ("access-card", "progress-pdf", "draft/pdf"):
        assert client.post(f"{API}/cases/{path}", json=wrong).status_code == 401

    vault = client.post(f"{API}/vault").json()
    vault = {key: vault[key] for key in ("vault_code", "passphrase")}
    text = text_of(client.post(f"{API}/vault/access-card", json=vault))
    assert vault["vault_code"] in text and vault["passphrase"] in text
    wrong = {**vault, "passphrase": "wrong-wrong-wrong-wrong"}
    assert client.post(f"{API}/vault/access-card", json=wrong).status_code == 401


def test_draft_and_progress_pdfs_for_both_sides(http_client):
    client, sessions = http_client
    reviewer = _staff_headers(client, sessions, "reviewer@example.test", "reviewer")
    officer = _staff_headers(client, sessions, "officer@example.test", "officer")
    case = report(client)
    login = {key: case[key] for key in ("complaint_id", "passphrase")}
    case_id = _case_id(sessions, case["complaint_id"])
    staff_path = f"{API}/review/cases/{case_id}"

    assert client.post(f"{API}/cases/draft/pdf", json=login).status_code == 404
    assert client.post(f"{staff_path}/draft/pdf", headers=reviewer).status_code == 404
    client.post(
        f"{staff_path}/decision", json={"severity": "High", "reason": "Reviewed"}, headers=reviewer
    )
    client.post(f"{staff_path}/draft", headers=reviewer)
    with sessions() as db:
        author = db.scalar(select(StaffUser).where(StaffUser.email == "reviewer@example.test"))
        db.add(CaseNote(case_id=case_id, staff_id=author.id, body="SECRET-NOTE"))
        db.commit()
    assert "Not approved yet" in text_of(client.post(f"{API}/cases/draft/pdf", json=login))
    draft = client.post(f"{API}/cases/draft", json=login).json()
    approval = {**login, "text_bn": draft["text_bn"], "text_en": "My own words. " * 5}
    assert client.post(f"{API}/cases/draft/approve", json=approval).status_code == 200

    for response in (
        client.post(f"{API}/cases/draft/pdf", json=login),
        client.post(f"{staff_path}/draft/pdf", headers=reviewer),
    ):
        text = text_of(response)
        assert "Approved by the complainant" in text and "My own words." in text
    for response in (
        client.post(f"{API}/cases/progress-pdf", json=login),
        client.post(f"{staff_path}/progress-pdf", headers=reviewer),
    ):
        text = text_of(response)
        assert "Draft ready" in text and "Draft approved" in text
        assert "SECRET-NOTE" not in text and "reviewer@example.test" not in text
        assert login["passphrase"] not in text
    for path in ("draft/pdf", "progress-pdf"):
        assert client.post(f"{staff_path}/{path}", headers=officer).status_code == 403
        assert client.post(f"{staff_path}/{path}").status_code == 401
    with sessions() as db:
        actions = set(db.scalars(select(AuditLog.action)))
    assert {"draft.downloaded", "case.progress_downloaded"} <= actions


def test_only_the_assigned_officer_downloads_the_case(pilot):  # noqa: F811
    client, sessions, people, ids, case_id, _, _ = pilot
    path = f"{API}/police/cases/{case_id}"
    with sessions() as db:
        approved_draft(db, case_id, ids["officer"])
    for name in ("report-pack", "progress-pdf"):
        assert client.post(f"{path}/{name}", headers=people["officer"]).status_code == 403
    assert client.post(f"{path}/claim", headers=people["officer"]).status_code == 200
    for name in ("report-pack", "progress-pdf"):
        assert "Claimed" in text_of(client.post(f"{path}/{name}", headers=people["officer"]))
        assert client.post(f"{path}/{name}", headers=people["second"]).status_code == 403

    gd = {"thana": "ধানমন্ডি", "district": "ঢাকা"}

    def ask(**extra):
        return client.post(
            f"{path}/gd-application", json={**gd, **extra}, headers=people["officer"]
        )

    assert "https://facebook.com/abuser" in text_of(ask())
    assert "GD-1234" in text_of(ask(gd_number="GD-1234", gd_date="2026-12-25"))
    assert ask(include_identity=True).status_code == 403  # nobody has consented
    assert ask(thana="").status_code == 422
    other = client.post(f"{path}/gd-application", json=gd, headers=people["second"])
    assert other.status_code == 403


@pytest.mark.parametrize("code, allowed", [("victim_withdrew", True), ("resolved", False)])
def test_a_case_ends_early_only_without_action(pilot, code, allowed):  # noqa: F811
    client, sessions, people, _, case_id, _, _ = pilot
    officer = people["officer"]
    path = f"{API}/police/cases/{case_id}"
    ending = {"status": "Closed", "reason": "They withdrew it", "reason_code": code}
    assert client.post(f"{path}/action", json=ending, headers=officer).status_code == 403
    client.post(f"{path}/claim", headers=officer)
    result = client.post(f"{path}/action", json=ending, headers=officer)
    assert result.status_code == (200 if allowed else 400)
    with sessions() as db:
        flags = db.scalars(select(CaseFlag.kind).where(CaseFlag.case_id == case_id)).all()
        assert ("closed_without_action" in flags) == allowed

    def listed(closed):
        found = client.get(f"{API}/police/queue?closed={closed}", headers=officer).json()["items"]
        return case_id in [item["id"] for item in found]

    assert listed("true") == allowed and listed("false") != allowed
    if allowed:
        again = client.post(f"{path}/action", json=ending, headers=officer)
        assert again.status_code == 400


def test_a_copied_passphrase_has_no_joined_letters():
    with pymupdf.open(
        stream=access_card("Case ID", "OBH-1", "fit office fluff affix"), filetype="pdf"
    ) as document:
        assert "fit office fluff affix" in document[0].get_text()
