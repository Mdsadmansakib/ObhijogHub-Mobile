"""Small PDFs in both languages: sign-in details, the complaint draft and the case's progress."""

from html import escape

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import Case, CaseEvent, ComplaintDraft
from app.services.drafts import latest_draft
from app.services.guidance import CLOSURE_REASONS
from app.services.report_pack import both, render, when

ROLES = {
    "victim": "Complainant / অভিযোগকারী",
    "reviewer": "Reviewer / পর্যালোচক",
    "administrator": "Administrator / প্রশাসক",
    "officer": "Officer / কর্মকর্তা",
    "supervisor": "Supervisor / তত্ত্বাবধায়ক",
    "system": "Automatic check / স্বয়ংক্রিয় পরীক্ষা",
}


def _line(text: str, style: str = "body") -> str:
    return f'<p class="{style}">{escape(text).replace(chr(10), "<br/>")}</p>'


def _heading(text: str) -> str:
    return f"<h2>{escape(text)}</h2>"


def _page(title: str, *parts: str) -> bytes:
    made = _line(f"Made on / তৈরির সময়: {when(utcnow())}", "small")
    return render(f"<h1>{escape(title)}</h1>{made}<hr/>{''.join(parts)}", {}, {})


def access_card(id_label: str, code: str, passphrase: str) -> bytes:
    """What a person needs to open a case or vault again. We cannot recover a passphrase."""
    return _page(
        "ObhijogHub: sign-in details / প্রবেশের তথ্য",
        _heading(id_label),
        _line(code, "code"),
        _heading("Passphrase / পাসফ্রেজ"),
        _line(passphrase, "code"),
        _line(
            "Anyone with this page can open your case or vault. Keep it where nobody else will find "
            "it, and delete it from a shared phone.\n"
            "এই পাতা যার কাছে থাকবে, সে-ই আপনার কেস বা ভল্ট খুলতে পারবে। এমন জায়গায় রাখুন যেখানে অন্য কেউ "
            "পাবে না, এবং ফোনটি অন্য কেউ ব্যবহার করলে মুছে ফেলুন।"
        ),
        _line(
            "Nobody can recover the passphrase if it is lost.\n"
            "পাসফ্রেজ হারালে কেউ তা ফিরিয়ে দিতে পারবে না।"
        ),
        _line("Emergency / জরুরি সহায়তা: 999, 109"),
    )


def draft_pdf(case: Case, draft: ComplaintDraft) -> bytes:
    state = (
        f"Approved by the complainant / অভিযোগকারী অনুমোদন করেছেন: {when(draft.approved_at)}"
        if draft.approved_at
        else "Not approved yet / এখনো অনুমোদিত নয়"
    )
    return _page(
        "ObhijogHub: complaint draft / অভিযোগের খসড়া",
        _line(f"Complaint ID / অভিযোগ নম্বর: {case.complaint_id}"),
        _line(f"Version / সংস্করণ: {draft.version}"),
        _line(state),
        _heading("Complaint in Bangla / বাংলা অভিযোগ"),
        _line(draft.text_bn),
        _heading("Complaint in English / ইংরেজি অভিযোগ"),
        _line(draft.text_en),
        _line(
            "This is not a police filing or legal advice.\n"
            "এটি পুলিশের কাছে দায়ের করা মামলা বা আইনি পরামর্শ নয়।",
            "small",
        ),
    )


def progress_pdf(db: Session, case: Case) -> bytes:
    """Every step so far. Internal notes and names are never included."""
    events = db.scalars(
        select(CaseEvent).where(CaseEvent.case_id == case.id).order_by(CaseEvent.created_at)
    ).all()
    draft = latest_draft(db, case.id)
    facts = [
        f"Complaint ID / অভিযোগ নম্বর: {case.complaint_id}",
        f"Title / শিরোনাম: {case.title}",
        f"Status / অবস্থা: {both(case.status)}",
        f"Severity / গুরুত্ব: {both(case.severity)}",
    ]
    if draft and draft.approved_at:
        facts.append(f"Draft approved / খসড়া অনুমোদিত: {when(draft.approved_at)}")
    if case.external_reference:
        facts.append(f"GD or case number / জিডি বা মামলা নম্বর: {case.external_reference}")
    closed = next((item for item in CLOSURE_REASONS if item["code"] == case.resolution_code), None)
    if closed:
        facts.append(f"Closed because / বন্ধের কারণ: {closed['name']['en']} / {closed['name']['bn']}")
    return _page(
        "ObhijogHub: case progress / কেসের অগ্রগতি",
        *(_line(fact) for fact in facts),
        _heading("Timeline / ঘটনাক্রম"),
        *(
            _line(f"{when(event.created_at)}: {both(event.new_status)}")
            + _line(f"{ROLES.get(event.actor_role, event.actor_role)}: {event.reason}", "small")
            for event in events
        ),
    )
