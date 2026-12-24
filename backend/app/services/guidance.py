"""Plain-language help in Bangla and English: privacy levels, reporting guides, rights, channels.

This is general information, never legal advice. Contacts and legal references live in database
tables that administrators edit; only the step-by-step wording is kept here.
"""


def _t(bn: str, en: str) -> dict:
    return {"bn": bn, "en": en}


DISCLAIMER = _t(
    "এটি সাধারণ তথ্য, আইনি পরামর্শ নয়।", "This is general information, not legal advice."
)

PRIVACY_LEVELS = [
    {
        "level": 1,
        "name": _t("বেনামি", "Anonymous"),
        "needs": _t("কিছুই লাগে না", "Nothing"),
        "limit": _t(
            "আপনি কে তা কেউ জানবে না। তবে শুধু এই স্তরে আনুষ্ঠানিক মামলা শুরু করা যায় না।",
            "Nobody learns who you are, but this level alone cannot start a formal case.",
        ),
    },
    {
        "level": 2,
        "name": _t("গোপনীয়", "Confidential"),
        "needs": _t("ফোন নম্বর যাচাই", "A verified phone number"),
        "limit": _t(
            "আপনার নম্বর এনক্রিপ্ট করা থাকে। আপনি সম্মতি দিলেই কেবল দায়িত্বপ্রাপ্ত কর্মকর্তা তা দেখতে পারেন।",
            "Your number is encrypted. The assigned officer sees it only if you agree.",
        ),
    },
    {
        "level": 3,
        "name": _t("যাচাইকৃত", "Verified"),
        "needs": _t("ফোন নম্বর যাচাই ও নাম", "A verified phone number and your name"),
        "limit": _t(
            "আনুষ্ঠানিক মামলার জন্য সবচেয়ে উপযুক্ত। লিখিত অনুমতি দিয়ে প্রতিনিধি রাখতে পারেন।",
            "Best suited to a formal case. You can authorise a representative in writing.",
        ),
    },
]

_SAVE_FIRST = (
    "রিপোর্ট করার আগে স্ক্রিনশট নিন এবং লিংক কপি করে রাখুন।",
    "Before reporting, take a screenshot and copy the link.",
)


def _guide(code: str, name: str, url: str, *steps: tuple[str, str]) -> dict:
    return {
        "code": code,
        "name": name,
        "url": url,
        "steps": [_t(*step) for step in (_SAVE_FIRST, *steps)],
    }


PLATFORM_GUIDES = [
    _guide(
        "facebook",
        "Facebook",
        "https://www.facebook.com/help/reportlinks",
        (
            "পোস্ট, মন্তব্য বা প্রোফাইলের পাশে তিন ডট (⋯) মেনু খুলুন।",
            "Open the three-dot (⋯) menu on the post, comment or profile.",
        ),
        ("‘Report’ বেছে নিন।", "Choose “Report”."),
        (
            "হয়রানি, নগ্নতা বা ভুয়া পরিচয়—যেটি মেলে সেটি বেছে জমা দিন।",
            "Pick the reason that fits, such as harassment, nudity or pretending to be someone, and submit.",
        ),
        ("এরপর প্রোফাইলটি ব্লক করুন।", "Then block the profile."),
    ),
    _guide(
        "messenger",
        "Messenger",
        "https://www.facebook.com/help/messenger-app",
        ("কথোপকথনটি খুলে উপরের নামে চাপুন।", "Open the conversation and tap the name at the top."),
        ("নিচে নেমে ‘Report’ বেছে নিন।", "Scroll down and choose “Report”."),
        ("কারণ বেছে জমা দিন, তারপর ব্লক করুন।", "Pick a reason, submit, then block the person."),
        (
            "চ্যাট মুছবেন না; এটি আপনার প্রমাণ।",
            "Do not delete the chat; it is your evidence.",
        ),
    ),
    _guide(
        "instagram",
        "Instagram",
        "https://help.instagram.com/",
        (
            "পোস্ট বা প্রোফাইলের তিন ডট (⋯) মেনু খুলুন; বার্তা হলে সেটি চেপে ধরুন।",
            "Open the three-dot (⋯) menu on the post or profile; for a message, press and hold it.",
        ),
        ("‘Report’ বেছে কারণ জানান।", "Choose “Report” and give the reason."),
        ("অ্যাকাউন্টটি ব্লক বা রেস্ট্রিক্ট করুন।", "Block or restrict the account."),
    ),
    _guide(
        "tiktok",
        "TikTok",
        "https://support.tiktok.com/en/safety-hc/report-a-problem",
        ("ভিডিওতে ‘Share’ চাপুন অথবা ভিডিও চেপে ধরুন।", "Tap “Share” on the video, or press and hold it."),
        ("‘Report’ বেছে কারণ জানিয়ে জমা দিন।", "Choose “Report”, pick the reason and submit."),
        (
            "প্রোফাইল রিপোর্ট করতে প্রোফাইলের ‘Share’ মেনু ব্যবহার করুন।",
            "To report a profile, use the share menu on the profile page.",
        ),
    ),
    _guide(
        "youtube",
        "YouTube",
        "https://support.google.com/youtube/answer/2802027",
        ("ভিডিও বা মন্তব্যের মেনু থেকে ‘Report’ বেছে নিন।", "Choose “Report” from the menu on the video or comment."),
        ("কারণ বেছে জমা দিন।", "Pick the reason and submit."),
        (
            "আপনার অনুমতি ছাড়া আপনার ছবি বা তথ্য থাকলে গোপনীয়তা লঙ্ঘনের অভিযোগ করুন।",
            "If it shows you or your details without permission, use the privacy complaint process.",
        ),
    ),
    _guide(
        "whatsapp",
        "WhatsApp",
        "https://faq.whatsapp.com/",
        ("চ্যাট খুলে উপরের নামে চাপুন।", "Open the chat and tap the name at the top."),
        ("নিচে নেমে ‘Report’ বেছে নিন।", "Scroll down and choose “Report”."),
        (
            "ব্লক করার আগে চ্যাট এক্সপোর্ট করুন অথবা স্ক্রিনশট রাখুন। ‘চ্যাট মুছুন’ বেছে নেবেন না।",
            "Export the chat or keep screenshots before blocking. Do not choose to delete the chat.",
        ),
    ),
]

ACCOUNT_RECOVERY = {
    "platforms": [
        {"code": "facebook", "name": "Facebook", "url": "https://www.facebook.com/hacked"},
        {"code": "instagram", "name": "Instagram", "url": "https://www.instagram.com/hacked/"},
        {
            "code": "google",
            "name": "Google / YouTube",
            "url": "https://accounts.google.com/signin/recovery",
        },
        {"code": "whatsapp", "name": "WhatsApp", "url": "https://faq.whatsapp.com/"},
        {"code": "tiktok", "name": "TikTok", "url": "https://support.tiktok.com/en/log-in-troubleshoot"},
    ],
    "steps": [
        _t(
            "আগে ইমেইলের পাসওয়ার্ড বদলান, কারণ ইমেইল দিয়েই অন্য অ্যাকাউন্ট ফেরত পাওয়া যায়।",
            "Change your email password first, because email is how other accounts are recovered.",
        ),
        _t(
            "প্ল্যাটফর্মের নিজস্ব রিকভারি পাতা খুলুন। যে ফোনে আগে লগ ইন করতেন সেটিই ব্যবহার করুন।",
            "Open the platform's own recovery page, on a phone you have used to log in before.",
        ),
        _t(
            "নতুন ও আলাদা পাসওয়ার্ড দিন।",
            "Set a new password that you use nowhere else.",
        ),
        _t(
            "লগ ইন থাকা অচেনা ডিভাইসগুলো থেকে সাইন আউট করুন।",
            "Sign out devices you do not recognise.",
        ),
        _t("দুই ধাপের যাচাই চালু করুন।", "Turn on two-step verification."),
        _t(
            "রিকভারি ফোন ও ইমেইল আপনার কি না দেখুন।",
            "Check that the recovery phone and email are yours.",
        ),
        _t(
            "বন্ধুদের জানান, যেন তারা হ্যাকারকে টাকা বা কোড না পাঠান।",
            "Tell your contacts, so they do not send money or codes to the attacker.",
        ),
    ],
    "warning": _t(
        "কাউকে ওটিপি বা পাসওয়ার্ড দেবেন না। টাকা নিয়ে অ্যাকাউন্ট ফেরত দেওয়ার প্রস্তাব প্রায়ই প্রতারণা।",
        "Never share a one-time code or password. Offers to recover an account for money are often scams.",
    ),
}

COMMON_RIGHTS = [
    _t(
        "আপনি থানায় সাধারণ ডায়েরি (জিডি) বা অভিযোগ করতে পারেন।",
        "You can file a general diary (GD) or a complaint at a police station.",
    ),
    _t(
        "প্ল্যাটফর্মকে ক্ষতিকর কনটেন্ট সরাতে বলতে পারেন।",
        "You can ask the platform to remove harmful content.",
    ),
    _t(
        "পরিচয় কতটা জানাবেন তা এখানে আপনি ঠিক করেন, আর সম্মতি পরে ফিরিয়ে নিতে পারেন।",
        "Here you decide how much identity to share, and you can withdraw consent later.",
    ),
]

RIGHTS_TIPS = {
    "abusive_comments": _t(
        "মন্তব্যের লিংকসহ স্ক্রিনশট রাখুন; জবাব দেওয়ার দরকার নেই।",
        "Keep screenshots that show the link. You do not have to reply.",
    ),
    "sexual_harassment": _t(
        "এটি আপনার দোষ নয়। নারীদের জন্য পুলিশের আলাদা সাইবার সহায়তা আছে।",
        "This is not your fault. Police have a dedicated cyber support service for women.",
    ),
    "doxxing": _t(
        "ঠিকানা বা নম্বর ফাঁস হলে পরিবারকে জানান এবং প্ল্যাটফর্মকে দ্রুত সরাতে বলুন।",
        "If your address or number is out, tell your family and ask the platform to remove it quickly.",
    ),
    "threats": _t(
        "এখনই বিপদ মনে হলে ৯৯৯-এ কল করুন; অভিযোগ পরে করা যাবে।",
        "If you feel in danger now, call 999 first. The report can wait.",
    ),
    "hate_speech": _t(
        "ধর্ম, জাতি বা লিঙ্গ পরিচয় নিয়ে আক্রমণ হলে পুরো পোস্ট ও প্রসঙ্গ সংরক্ষণ করুন।",
        "If the attack is about religion, ethnicity or gender, save the full post and its context.",
    ),
    "sextortion": _t(
        "টাকা দেবেন না; টাকা দিলে দাবি সাধারণত বাড়ে। কথোপকথন মুছবেন না।",
        "Do not pay; paying usually brings more demands. Do not delete the conversation.",
    ),
    "intimate_image_abuse": _t(
        "সম্মতি ছাড়া ছবি ছড়ানোর দায় আপনার নয়। StopNCII ছবি আপলোড না করেই তা ব্লক করতে সাহায্য করে।",
        "Sharing without consent is not your fault. StopNCII helps block an image without uploading it.",
    ),
    "deepfake_abuse": _t(
        "ছবিটি বদলানো বলে জানিয়ে রিপোর্ট করুন, আর আসল ছবিটি থাকলে রেখে দিন।",
        "Report it as altered, and keep the original image if you have it.",
    ),
    "impersonation": _t(
        "ভুয়া প্রোফাইলের লিংক রাখুন এবং বন্ধুদেরও রিপোর্ট করতে বলুন।",
        "Save the fake profile's link and ask friends to report it too.",
    ),
    "hacking": _t(
        "আগে ইমেইল সুরক্ষিত করুন, তারপর অ্যাকাউন্ট উদ্ধারের ধাপগুলো অনুসরণ করুন।",
        "Secure your email first, then follow the account recovery steps.",
    ),
    "cyberstalking": _t(
        "কবে কী ঘটেছে তার তালিকা রাখুন এবং লোকেশন শেয়ারিং বন্ধ করুন।",
        "Keep a dated list of incidents and turn off location sharing.",
    ),
    "extortion": _t(
        "টাকা দেবেন না। দাবি, নম্বর ও লেনদেনের তথ্য সংরক্ষণ করুন।",
        "Do not pay. Save the demand, the numbers used and any transaction details.",
    ),
    "defamation": _t(
        "কে, কবে, কোথায় লিখেছে তা সংরক্ষণ করুন; মানহানির প্রশ্নে আইনজীবীর পরামর্শ নিন।",
        "Record who posted what and when. For defamation, speak to a lawyer.",
    ),
    "body_shaming": _t(
        "ব্লক করা দুর্বলতা নয়। বিশ্বস্ত কারও সঙ্গে কথা বলুন।",
        "Blocking is not weakness. Talk to someone you trust.",
    ),
    "self_harm_incitement": _t(
        "এমন বার্তা গুরুতর। আপনি নিরাপদ বোধ না করলে এখনই ৯৯৯-এ কল করুন।",
        "Messages like this are serious. If you do not feel safe, call 999 now.",
    ),
    "child_grooming": _t(
        "শিশুকে দোষ দেবেন না। চ্যাট রেখে দিন এবং ১০৯-এ কল করুন।",
        "Do not blame the child. Keep the chat and call 109.",
    ),
    "bribery": _t(
        "কে, কবে, কোথায়, কত টাকা চেয়েছেন লিখে রাখুন। দুদকের হটলাইন ১০৬।",
        "Write down who asked for how much, when and where. The Anti-Corruption Commission hotline is 106.",
    ),
    "official_extortion": _t(
        "রসিদ, বার্তা ও নাম-পদবি সংরক্ষণ করুন। তাৎক্ষণিক বিপদে ৯৯৯, দুর্নীতির অভিযোগে ১০৬।",
        "Keep receipts, messages, names and positions. Call 999 in danger and 106 to report corruption.",
    ),
}

SAFETY_PLAN = [
    _t(
        "এখনই বিপদে থাকলে ৯৯৯-এ কল করুন, অথবা নিরাপদ জায়গায় যান।",
        "If you are in danger now, call 999 or go somewhere safe.",
    ),
    _t("বিশ্বস্ত একজনকে সব জানান।", "Tell one person you trust what is happening."),
    _t(
        "টাকা, ছবি বা কোড পাঠাবেন না, আর একা দেখা করতে যাবেন না।",
        "Do not send money, pictures or codes, and do not go to meet the person alone.",
    ),
    _t("কথোপকথন মুছবেন না; স্ক্রিনশট রাখুন।", "Do not delete conversations; keep screenshots."),
    _t(
        "লোকেশন শেয়ারিং বন্ধ করুন এবং পাসওয়ার্ড বদলান।",
        "Turn off location sharing and change your passwords.",
    ),
]

SELF_HARM_SUPPORT = _t(
    "আপনি একা নন। এখনই কারও সঙ্গে কথা বলুন—৯৯৯-এ কল করুন অথবা বিশ্বস্ত কাউকে পাশে ডাকুন। অভিযোগ পরে করলেও চলবে।",
    "You are not alone. Please talk to someone now: call 999, or ask someone you trust to be with you. The report can wait.",
)

# Directory codes, most relevant first, for each kind of report.
CHANNELS = {
    "sexual_harassment": ["pcsw", "109"],
    "sextortion": ["stopncii", "pcsw", "109"],
    "intimate_image_abuse": ["stopncii", "pcsw", "109"],
    "deepfake_abuse": ["stopncii", "pcsw"],
    "child_grooming": ["109", "takeitdown"],
    "threats": ["999", "pcsw"],
    "self_harm_incitement": ["999", "109"],
    "bribery": ["106"],
    "official_extortion": ["106", "999"],
}
IMAGE_SIGNALS = {"sextortion", "intimate_image", "sexual_deepfake"}


def recommended_codes(abuse_type: str | None, severity: str, signals: list[str]) -> list[str]:
    codes: list[str] = []
    if severity == "Critical":
        codes += ["999", "109"]
    minor = "under_18" in signals
    if IMAGE_SIGNALS.intersection(signals):
        codes += ["stopncii", "pcsw"]
    codes += CHANNELS.get(abuse_type or "", ["pcsw"])
    if minor or abuse_type == "child_grooming":
        codes = [code for code in codes if code != "stopncii"]
        # StopNCII is for adults; images of anyone under 18 go to Take It Down.
        codes += ["109", "takeitdown"]
    return list(dict.fromkeys(codes))


CLOSURE_REASONS = [
    {"code": "resolved", "name": _t("সমাধান হয়েছে", "Resolved"), "no_action": False},
    {"code": "content_removed", "name": _t("কনটেন্ট সরানো হয়েছে", "Content removed"), "no_action": False},
    {"code": "case_filed", "name": _t("মামলা বা জিডি হয়েছে", "Case or GD filed"), "no_action": False},
    {"code": "victim_withdrew", "name": _t("অভিযোগকারী প্রত্যাহার করেছেন", "Withdrawn by the complainant"), "no_action": True},
    {"code": "insufficient_evidence", "name": _t("পর্যাপ্ত প্রমাণ নেই", "Not enough evidence"), "no_action": True},
    {"code": "outside_jurisdiction", "name": _t("এখতিয়ারের বাইরে", "Outside jurisdiction"), "no_action": True},
]
