"""The screenshot tool's word lists and trained text model, running on the server.

Python port of `app/static/capture/detector.js` and `text-model.js`, reading the same files, so a
message gets the same suggestions on the phone and here. The model is a small set of logistic
regressions over hashed words and letter groups (see text-model/NOTICE.md there). Every result is
a suggestion for a person to confirm.
"""

import json
import math
import re
import unicodedata
from array import array
from functools import lru_cache
from itertools import pairwise
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "static" / "capture"
POSSIBLE = 0.4
MAXIMUM = 0.97
BANGLA_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
ZERO_WIDTH = re.compile("[\u200b-\u200d\ufeff]")
LONE_BAR = re.compile(r"(^|\s)[|l](?=\s)")
PHONE = re.compile(r"(?<![0-9])(?:\+?880[- ]?|0)1[3-9][0-9]{2}[- ]?[0-9]{6}(?![0-9])")
NID = re.compile(r"(?<![0-9])(?:[0-9]{17}|[0-9]{13}|[0-9]{10})(?![0-9])")
EMAIL = re.compile(r"[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}", re.IGNORECASE)


def normalise(text: str) -> str:
    text = ZERO_WIDTH.sub("", unicodedata.normalize("NFC", text)).translate(BANGLA_DIGITS)
    text = LONE_BAR.sub(r"\1i", text).lower()
    return re.sub(r"\s+", " ", text).strip()


def _words(text: str) -> list[str]:
    out, current = [], ""
    for char in text:
        if char == "_" or unicodedata.category(char)[0] in "LMN":
            current += char
        elif current:
            out.append(current)
            current = ""
    return [*out, current] if current else out


def _hash(kind: str, text: str) -> int:
    value = 2166136261
    for point in (ord(kind), 0x3A, *map(ord, text)):
        value = ((value ^ point) * 16777619) & 0xFFFFFFFF
    return value


def features(raw: str, size: int) -> list[tuple[int, float]]:
    text = normalise(raw)
    words = _words(text)
    padded = f" {text} "
    keys = [("w", word) for word in words]
    keys += [("b", f"{a} {b}") for a, b in pairwise(words)]
    keys += [("c", padded[i : i + n]) for n in (2, 3, 4) for i in range(len(padded) - n + 1)]
    counts: dict[int, int] = {}
    for kind, value in keys:
        index = _hash(kind, value) & (size - 1)
        counts[index] = counts.get(index, 0) + 1
    pairs = [(index, 1 + math.log(count)) for index, count in sorted(counts.items())]
    norm = math.sqrt(sum(value * value for _, value in pairs)) or 1.0
    return [(index, value / norm) for index, value in pairs]


class TextModel:
    def __init__(self, meta: dict, weights: array):
        self.labels = meta["labels"]
        self.size = meta["dim"]
        self.weights = weights
        self.version = meta["version"]
        self.gate = meta["fusion"]["gate"]
        self.high_risk_gate = meta["fusion"]["highRiskGate"]
        if len(weights) != self.size * len(self.labels):
            raise RuntimeError("The text model files do not match")

    def predict(self, raw: str) -> dict[str, float]:
        """Probability for each label, including the general `any_abuse`."""
        width = len(self.labels)
        sums = [0.0] * width
        for index, value in features(raw, self.size):
            row = index * width
            for column in range(width):
                sums[column] += self.weights[row + column] * value
        return {
            label["id"]: 1 / (1 + math.exp(-(label["bias"] + label["scale"] * total)))
            for label, total in zip(self.labels, sums)
        }

    def score(self, name: str, probability: float) -> float:
        """Line a probability up with the shared scale: 0.4 is possible, 0.7 is likely."""
        limits = next(label["thresholds"] for label in self.labels if label["id"] == name)
        possible, likely = limits["possible"], limits["likely"]
        if probability >= likely:
            return 0.7 + 0.27 * (probability - likely) / max(1e-6, 1 - likely)
        if probability >= possible:
            return 0.4 + 0.3 * (probability - possible) / max(1e-6, likely - possible)
        return 0.0


@lru_cache(maxsize=1)
def model() -> TextModel:
    folder = DATA / "text-model"
    weights = array("b")
    weights.frombytes((folder / "model.bin").read_bytes())
    return TextModel(json.loads((folder / "model.json").read_text(encoding="utf-8")), weights)


@lru_cache(maxsize=1)
def lexicon() -> dict:
    def compiled(source: str) -> re.Pattern:
        # One entry in the shared file holds backspace characters where \b was meant.
        return re.compile(
            unicodedata.normalize("NFC", source).replace("\x08", r"\b"), re.IGNORECASE
        )

    raw = json.loads((DATA / "lexicon.json").read_text(encoding="utf-8"))
    return {
        "version": raw["version"],
        "rules": {
            label: [(compiled(source), weight) for source, weight in items]
            for label, items in raw["rules"].items()
        },
        "signals": {
            name: [compiled(source) for source in sources]
            for name, sources in raw["signals"].items()
        },
    }


def version() -> str:
    return f"{lexicon()['version']}+{model().version}"


def _doxxing(text: str, found) -> list[float]:
    phones = PHONE.findall(text)
    numbers = [re.sub(r"\D", "", phone) for phone in phones]
    ids = [
        value
        for value in NID.findall(text)
        if not re.match(r"8801[3-9]", value) and not any(n.endswith(value) for n in numbers)
    ]
    places = {
        match.group(0)
        for pattern in lexicon()["signals"]["address_place"]
        for match in pattern.finditer(text)
    }
    address_cue = found("address_cue")
    hits = []
    if phones:
        hits.append(0.75 if found("doxx_cue") else 0.55)
    if ids:
        hits.append(0.9 if found("nid_cue") else 0.5)
    if EMAIL.search(text):
        hits.append(0.7 if found("doxx_cue") or address_cue else 0.5)
    if found("address_part") or len(places) >= 2:
        hits.append(0.75 if address_cue else 0.5)
    return hits


def _combine(weights: list[float]) -> float:
    rest = math.prod(1 - weight for weight in weights)
    return round(min(MAXIMUM, 1 - rest), 2)


def detect(raw: str) -> dict[str, float]:
    """Suggested abuse types with a score from 0.4 (possible) to 0.97."""
    text = normalise(raw)
    if not text:
        return {}
    signals = lexicon()["signals"]
    scores: dict[str, list[float]] = {}

    def add(label: str, weight: float) -> None:
        scores.setdefault(label, []).append(weight)

    def found(name: str) -> bool:
        return any(pattern.search(text) for pattern in signals[name])

    for label, items in lexicon()["rules"].items():
        for pattern, weight in items:
            if pattern.search(text):
                add(label, weight)
    for weight in _doxxing(text, found):
        add("doxxing", weight)
    money = found("money")
    exposure = found("media") and found("spread")
    secrecy, sexual = found("secrecy_cue"), found("sexual_cue")
    if found("age_cue") and (secrecy or sexual):
        add("child_grooming", 0.85 if secrecy and sexual else 0.6)
    if exposure and ("intimate_image_abuse" in scores or "deepfake_abuse" in scores):
        add("intimate_image_abuse", 0.6)
    if "threats" in scores and "sexual_harassment" in scores:
        add("sexual_harassment", 0.5)
    threat = "threats" in scores
    _add_model(raw, scores, add)
    if money and exposure:
        scores["sextortion"] = [max(0.85, _combine(scores.get("sextortion", [])))]
    elif money and threat:
        scores["extortion"] = [max(0.75, _combine(scores.get("extortion", [])))]
    combined = {label: _combine(weights) for label, weights in scores.items()}
    return {label: score for label, score in combined.items() if score >= POSSIBLE}


def _add_model(raw: str, scores: dict[str, list[float]], add) -> None:
    """The model learned from comment datasets that are mostly abusive, so on everyday text it raises
    false alarms. It adds types to text the word lists already flagged; alone it only suggests
    "possible", and only when very sure. Threats need less certainty: they must rarely be missed."""
    trained = model()
    flagged = bool(scores)
    predictions = trained.predict(raw)
    overall = predictions.pop("any_abuse")
    overall_score = trained.score("any_abuse", overall)
    sure = overall >= trained.gate
    if not ((flagged and overall_score > 0) or overall >= trained.high_risk_gate):
        return
    typed = False
    for label, probability in predictions.items():
        if not flagged and not sure and label != "threats":
            continue
        score = trained.score(label, probability)
        if not flagged:
            score = min(score, 0.69)
        if score > 0:
            add(label, score)
            typed = True
    if not typed and not flagged and sure:
        add("abusive_comments", min(overall_score, 0.69))
