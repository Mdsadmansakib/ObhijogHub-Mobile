"""A General Diary (GD) application in Bangla, laid out the way a thana receives one.

Only a thana can register a GD. The page carries no seal or crest, says who prepared it, and
leaves the station's part empty unless the officer enters what the thana has already given.
"""

from datetime import date
from html import escape
from io import BytesIO

import pymupdf

from app.core.security import utcnow
from app.models import Case
from app.services.report_pack import DHAKA
from app.services.review_response import aware

STYLE = """
body { font-family: sans-serif; font-size: 11px; line-height: 1.35; }
h1 { font-size: 15px; text-align: center; margin: 0; }
p { margin: 0 0 6px 0; }
p.right { text-align: right; }
p.center { text-align: center; }
p.small { font-size: 8px; color: #444444; margin: 0; }
"""
PAGE = pymupdf.paper_rect("a4")
BODY = PAGE + (56, 48, -56, -70)
SIGNATURE_HEIGHT = 76
STATION_HEIGHT = 140
DIGITS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")
PLATFORMS = {
    "facebook": "ফেসবুক",
    "messenger": "মেসেঞ্জার",
    "instagram": "ইনস্টাগ্রাম",
    "whatsapp": "হোয়াটসঅ্যাপ",
    "tiktok": "টিকটক",
    "youtube": "ইউটিউব",
    "telegram": "টেলিগ্রাম",
    "imo": "ইমো",
}
NOTE = (
    "অভিযোগহাবে প্রস্তুত করা আবেদনপত্র। থানা জিডি নম্বর দিয়ে নিবন্ধন করার আগে এটি জিডি নয়।<br/>"
    "Application prepared in ObhijogHub. It is not a GD until a thana registers it."
)


def _dots(count: int) -> str:
    return "." * count


def _day(value: date) -> str:
    return value.strftime("%d/%m/%Y").translate(DIGITS) + " খ্রি."


def _place(page, rect, html: str) -> None:
    page.insert_htmlbox(rect, html, css=STYLE, scale_low=0.6)


def gd_application(
    case: Case,
    *,
    thana: str,
    district: str,
    identity: dict[str, str],
    gd_number: str | None = None,
    gd_date: date | None = None,
) -> bytes:
    thana, district = escape(thana.strip()), escape(district.strip())
    name = escape(identity.get("name") or _dots(60))
    phone = escape(identity.get("phone") or _dots(40))
    reported = aware(case.created_at).astimezone(DHAKA).date()
    own_case = case.targeted_person and case.reporter_role not in ("guardian", "institution")
    victim = (
        "আমি অনলাইনে হয়রানির শিকার হয়েছি"
        if own_case
        else "আমার পক্ষভুক্ত একজন ব্যক্তি অনলাইনে হয়রানির শিকার হয়েছেন"
    )
    facts = [f"অভিযোগহাব কেস নম্বর: {case.complaint_id}"]
    if case.platform:
        facts.append(f"মাধ্যম: {PLATFORMS.get(case.platform, escape(case.platform))}")
    if case.incident_url:
        facts.append(f"ঘটনার লিংক: {escape(case.incident_url)}")
    if case.abuser_profile_url:
        facts.append(f"অভিযুক্ত প্রোফাইলের লিংক: {escape(case.abuser_profile_url)}")
    account = escape(case.description).replace("\n", "<br/>")
    html = f"""
    <p class="right">তারিখ: {_day(utcnow().astimezone(DHAKA).date())}</p>
    <p>বরাবর,<br/>ভারপ্রাপ্ত কর্মকর্তা (ওসি)<br/>{thana} থানা<br/>{district}।</p>
    <p><b>বিষয়: সাধারণ ডায়েরি (জিডি) করার জন্য আবেদন।</b></p>
    <p>জনাব,</p>
    <p>যথাবিহিত সম্মানপূর্বক বিনীত নিবেদন এই যে, আমি নিম্নস্বাক্ষরকারী,</p>
    <p>নাম: {name}<br/>
    পিতা/স্বামীর নাম: {_dots(60)}<br/>
    মাতার নাম: {_dots(60)}<br/>
    বয়স: {_dots(16)} পেশা: {_dots(36)}<br/>
    জাতীয় পরিচয়পত্র/জন্মনিবন্ধন নম্বর: {_dots(44)}<br/>
    বর্তমান ঠিকানা: {_dots(80)}<br/>
    স্থায়ী ঠিকানা: {_dots(80)}<br/>
    মোবাইল নম্বর: {phone}</p>
    <p>এই মর্মে আপনার থানায় হাজির হয়ে জানাচ্ছি যে, {victim} এবং
    {_day(reported)} তারিখে অভিযোগহাবে বিষয়টি জানিয়েছি। ঘটনার তারিখ ও সময়: {_dots(40)}</p>
    <p><b>ঘটনা: {escape(case.title)}</b></p>
    <p>{account}</p>
    <p>{"<br/>".join(facts)}</p>
    <p>এমতাবস্থায় বিষয়টি ভবিষ্যতের জন্য সাধারণ ডায়েরিভুক্ত করে রাখা একান্ত প্রয়োজন।</p>
    <p>অতএব, মহোদয়ের নিকট বিনীত আবেদন, উপরোক্ত বিষয়টি আপনার থানায় সাধারণ ডায়েরিভুক্ত করে
    প্রয়োজনীয় আইনানুগ ব্যবস্থা গ্রহণে আপনার মর্জি হয়।</p>
    """

    output = BytesIO()
    writer = pymupdf.DocumentWriter(output)
    story = pymupdf.Story(html=html, user_css=STYLE)
    more = 1
    while more:
        device = writer.begin_page(PAGE)
        more, filled = story.place(BODY)
        story.draw(device)
        writer.end_page()
    writer.close()

    with pymupdf.open(stream=output.getvalue(), filetype="pdf") as document:
        page = document[-1]
        top = filled[3] + 6
        if top + SIGNATURE_HEIGHT + STATION_HEIGHT > BODY.y1:
            page = document.new_page(width=PAGE.width, height=PAGE.height)
            top = BODY.y0
        _place(
            page,
            pymupdf.Rect(BODY.x1 - 220, top, BODY.x1, top + SIGNATURE_HEIGHT),
            f"<p>বিনীত নিবেদক,</p><p><br/>{_dots(44)}<br/>আবেদনকারীর স্বাক্ষর</p>",
        )
        box = pymupdf.Rect(
            BODY.x0, top + SIGNATURE_HEIGHT, BODY.x1, top + SIGNATURE_HEIGHT + STATION_HEIGHT
        )
        page.draw_rect(box, color=(0, 0, 0), width=0.8)
        number = escape(gd_number.strip()) if gd_number else _dots(30)
        registered = _day(gd_date) if gd_date else _dots(30)
        _place(
            page,
            box + (10, 6, -10, -4),
            f"""<p class="center"><b>থানা কর্তৃক পূরণীয়</b></p>
            <p>জিডি নম্বর: {number} &#160;&#160; তারিখ: {registered} &#160;&#160; সময়: {_dots(20)}<br/>
            তদন্তকারী কর্মকর্তার নাম ও পদবি: {_dots(60)}<br/>
            মোবাইল নম্বর: {_dots(50)}</p>
            <p class="right"><br/>{_dots(50)}<br/>ডিউটি অফিসারের নাম, পদবি, স্বাক্ষর ও সিল</p>""",
        )
        for number_on_page, sheet in enumerate(document, 1):
            _place(
                sheet,
                pymupdf.Rect(BODY.x0, PAGE.y1 - 60, BODY.x1, PAGE.y1 - 24),
                f'<p class="small center">{NOTE}<br/>পৃষ্ঠা {str(number_on_page).translate(DIGITS)}'
                f"/{str(len(document)).translate(DIGITS)}</p>",
            )
        document.subset_fonts()
        return document.tobytes(garbage=3, deflate=True)
