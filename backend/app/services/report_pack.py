"""Generate a victim-authorised PDF in Bangla and English, with the evidence pictures.

The signed timestamp tokens are attached to the PDF, so an examiner can check them without us.
"""

from datetime import datetime
from html import escape
from io import BytesIO

import pymupdf
from PIL import Image, ImageFilter
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Case, CaseEvent, Evidence, ReviewDecision
from app.services.drafts import latest_draft
from app.services.evidence import (
    analyse_content,
    capture_details,
    possibly_explicit,
    read_derivative,
    read_verified,
)
from app.services.evidence_adapters import scan_status, timestamp_status
from app.services.forensics import (
    DISCLAIMER_BN,
    DISCLAIMER_EN,
    FORENSIC_TYPES,
    ForensicsUnavailable,
)
from app.services.reporting import DHAKA
from app.services.review_response import aware

STYLE = """
body { font-family: sans-serif; }
h1 { font-size: 20px; color: #083d43; }
h2 { font-size: 13px; color: #083d43; margin: 12px 0 4px 0; }
p.body { font-size: 10px; margin: 0 0 8px 0; }
p.code { font-family: monospace; font-size: 16px; font-weight: bold; margin: 0 0 10px 0; }
p.small { font-size: 8px; color: #52686a; margin: 0 0 6px 0; }
"""
PICTURE_SIDE = 900
PICTURE_WIDTH = 260
MAX_PICTURE_HEIGHT = 340
STATUS_BN = {
    "Submitted": "জমা হয়েছে",
    "Reviewed": "পর্যালোচিত",
    "Draft ready": "খসড়া প্রস্তুত",
    "Sent to unit": "ইউনিটে পাঠানো হয়েছে",
    "Claimed": "গৃহীত হয়েছে",
    "Investigation started": "তদন্ত শুরু হয়েছে",
    "Platform request sent": "প্ল্যাটফর্মে অনুরোধ পাঠানো হয়েছে",
    "Action taken": "পদক্ষেপ নেওয়া হয়েছে",
    "Closed": "বন্ধ",
    "Critical": "সংকটজনক",
    "High": "উচ্চ",
    "Medium": "মাঝারি",
    "Low": "নিম্ন",
}
REPORTER_ROLES = {
    "guardian": "Guardian / অভিভাবক",
    "institution": "Institution / প্রতিষ্ঠান",
}


def render(html: str, pictures: dict[str, bytes], tokens: dict[str, bytes]) -> bytes:
    # PyMuPDF shapes Bangla conjuncts and brings its own Bangla font; ReportLab does neither.
    output = BytesIO()
    writer = pymupdf.DocumentWriter(output)
    archive = pymupdf.Archive()
    for name, content in pictures.items():
        archive.add(content, name)
    story = pymupdf.Story(html=html, user_css=STYLE, archive=archive)
    page = pymupdf.paper_rect("a4")
    more = 1
    while more:
        device = writer.begin_page(page)
        more, _ = story.place(page + (42, 48, -42, -48))
        story.draw(device)
        writer.end_page()
    writer.close()
    if not tokens:
        return output.getvalue()
    with pymupdf.open(stream=output.getvalue(), filetype="pdf") as document:
        for name, token in tokens.items():
            document.embfile_add(name, token, filename=name, desc="RFC 3161 timestamp token")
        return document.tobytes(garbage=3, deflate=True)


def when(value: datetime) -> str:
    return aware(value).astimezone(DHAKA).strftime("%d %b %Y, %H:%M:%S") + " (Dhaka)"


def both(value: str) -> str:
    return f"{value} / {STATUS_BN[value]}" if value in STATUS_BN else value


def _picture(content: bytes, covered: bool) -> tuple[bytes, int, int]:
    """A smaller JPEG with its size on the page. Covered pictures keep no usable detail."""
    with Image.open(BytesIO(content)) as source:
        image = source.convert("RGB")
    image.thumbnail((PICTURE_SIDE, PICTURE_SIDE))
    if covered:
        size = image.size
        image.thumbnail((16, 16))
        image = image.resize(size).filter(ImageFilter.GaussianBlur(max(size) / 24))
    output = BytesIO()
    image.save(output, "JPEG", quality=82)
    scale = min(PICTURE_WIDTH / image.width, MAX_PICTURE_HEIGHT / image.height)
    return output.getvalue(), max(1, int(image.width * scale)), max(1, int(image.height * scale))


def build_report_pack(db: Session, case: Case, *, uncover_pictures: bool = False) -> bytes:
    """`uncover_pictures` is the reporter's own choice to show pictures that may be explicit."""
    draft = latest_draft(db, case.id)
    if not draft or not draft.approved_at:
        raise ValueError("Victim-approved draft is required")
    events = db.scalars(
        select(CaseEvent).where(CaseEvent.case_id == case.id).order_by(CaseEvent.created_at)
    ).all()
    evidence = db.scalars(
        select(Evidence).where(Evidence.case_id == case.id).order_by(Evidence.local_sealed_at)
    ).all()
    decisions = db.scalars(
        select(ReviewDecision)
        .where(ReviewDecision.case_id == case.id)
        .order_by(ReviewDecision.created_at)
    ).all()
    findings = {}
    pictures: dict[str, bytes] = {}
    sizes: dict[str, tuple[int, int, bool]] = {}
    tokens = {}
    for item in evidence:
        # Abort the pack if any sealed original fails verification.
        content = read_verified(db, item)
        if item.media_type in FORENSIC_TYPES:
            try:
                findings[item.id] = analyse_content(item, content)
            except ForensicsUnavailable:
                findings[item.id] = None
        if item.derivative_storage_key:
            covered = possibly_explicit(item) and not uncover_pictures
            derivative = read_derivative(db, item, None, "evidence.added_to_report_pack")
            picture, width, height = _picture(derivative, covered)
            pictures[f"{item.id}.jpg"] = picture
            sizes[item.id] = (width, height, covered)
        if item.trusted_timestamp_token:
            tokens[f"{item.id}.tst"] = item.trusted_timestamp_token
    body = []

    def line(text: str, style: str = "body"):
        body.append(f'<p class="{style}">{escape(text).replace(chr(10), "<br/>")}</p>')

    def heading(text: str):
        body.append(f"<h2>{escape(text)}</h2>")

    body.append("<h1>ObhijogHub: evidence report pack / প্রমাণসহ অভিযোগপত্র</h1>")
    line(
        "This is a report prepared by the complainant. It is not a police filing or legal advice.\n"
        "এটি অভিযোগকারীর তৈরি প্রতিবেদন। এটি পুলিশের কাছে দায়ের করা মামলা বা আইনি পরামর্শ নয়।",
        "small",
    )
    body.append("<hr/>")
    line(f"Complaint ID / অভিযোগ নম্বর: {case.complaint_id}")
    line(f"Status / অবস্থা: {both(case.status)}")
    line(f"Severity / গুরুত্ব: {both(case.severity)}")
    line(f"Privacy level / গোপনীয়তার স্তর: {case.privacy_level}")
    if case.reporter_role in REPORTER_ROLES:
        name = f" ({case.institution_name})" if case.institution_name else ""
        line(f"Reported by / অভিযোগ করেছেন: {REPORTER_ROLES[case.reporter_role]}{name}")
    line(f"Incident title / ঘটনার শিরোনাম: {case.title}")
    if case.incident_url:
        line(f"Link / লিংক: {case.incident_url}")
    if case.abuser_profile_url:
        line(f"Reported profile / অভিযুক্ত প্রোফাইল: {case.abuser_profile_url}")
    heading("Timeline / ঘটনাক্রম")
    for event in events:
        line(
            f"{when(event.created_at)} | {both(event.new_status)} | {event.actor_role} | "
            f"{event.reason}",
            "small",
        )
    heading("Evidence certificate / প্রমাণের সনদ")
    line(
        "Every hash was checked again while this file was made.\n"
        "এই ফাইল তৈরির সময় প্রতিটি হ্যাশ আবার যাচাই করা হয়েছে।",
        "small",
    )
    if not evidence:
        line("No sealed evidence files. / কোনো সংরক্ষিত প্রমাণ নেই।", "small")
    for number, item in enumerate(evidence, 1):
        line(f"{number}. {item.original_filename}")
        line(
            f"ID: {item.id} | {item.media_type} | {item.size} bytes | uploader: {item.uploader_role}",
            "small",
        )
        line(f"SHA-256: {item.sha256}", "small")
        line(f"Sealed / সংরক্ষণের সময়: {when(item.local_sealed_at)}", "small")
        stamped = f": {when(item.trusted_timestamp_at)}" if item.trusted_timestamp_at else ""
        attached = f" | attached as {item.id}.tst" if item.trusted_timestamp_token else ""
        line(f"{timestamp_status(item)}{stamped}{attached}", "small")
        line(f"Malware scan: {scan_status(item)}", "small")
        if item.source_url:
            line(f"Source / উৎস: {item.source_url}", "small")
        if camera := capture_details(item):
            place = (
                f"{camera['latitude']}, {camera['longitude']}"
                if camera["latitude"] is not None and camera["longitude"] is not None
                else "not recorded"
            )
            line(
                f"Taken with the in-app camera (as reported by the phone): {camera['captured_at']} "
                f"| place: {place} | {camera['device']}, {camera['system']}",
                "small",
            )
        if item.id in sizes:
            width, height, covered = sizes[item.id]
            body.append(f'<p><img src="{item.id}.jpg" width="{width}" height="{height}"/></p>')
            if covered:
                line(
                    "Covered because it may be private. The original is kept safely.\n"
                    "ব্যক্তিগত হতে পারে বলে ঢেকে রাখা হয়েছে। মূল ফাইল নিরাপদে আছে।",
                    "small",
                )
    heading("Forensic findings / ফরেনসিক লক্ষণ")
    line(
        "Signs of manipulation, not a verdict. / এগুলো সম্পাদনার লক্ষণ, চূড়ান্ত সিদ্ধান্ত নয়।", "small"
    )
    if not findings:
        line("No images or audio files were checked. / কোনো ছবি বা অডিও পরীক্ষা করা হয়নি।", "small")
    for item in evidence:
        if item.id not in findings:
            continue
        report = findings[item.id]
        if report is None:
            line(
                f"{item.original_filename}: the file could not be decoded for analysis. / "
                "ফাইলটি পড়া যায়নি।",
                "small",
            )
            continue
        risk = report["risk"]
        line(
            f"{item.original_filename}: {risk['label_en']} / {risk['label_bn']} "
            f"(score {risk['score']} of 100)",
            "small",
        )
        for reason in report["reasons"]:
            line(f"- {reason['en']}\n- {reason['bn']}", "small")
    if findings:
        line(f"{DISCLAIMER_EN}\n{DISCLAIMER_BN}", "small")
    heading("Human review decisions / পর্যালোচকের সিদ্ধান্ত")
    if not decisions:
        line("No human review decision recorded. / এখনো কোনো সিদ্ধান্ত নেই।", "small")
    for decision in decisions:
        line(
            f"{when(decision.created_at)} | Severity / গুরুত্ব: {both(decision.severity)} | "
            f"Reason / কারণ: {decision.reason}",
            "small",
        )
    heading("Complaint in Bangla / বাংলা অভিযোগ")
    line(draft.text_bn)
    heading("Complaint in English / ইংরেজি অভিযোগ")
    line(draft.text_en)
    line(
        "The complainant approved both texts. Possible offences are subject to legal review; no "
        "finding of guilt or crime is made.\n"
        "অভিযোগকারী দুটি লেখাই অনুমোদন করেছেন। সম্ভাব্য অপরাধ আইনি যাচাইসাপেক্ষ; এখানে কাউকে দোষী বলা হয়নি।",
        "small",
    )
    return render("".join(body), pictures, tokens)
