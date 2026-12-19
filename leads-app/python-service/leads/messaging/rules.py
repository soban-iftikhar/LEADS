"""Pure rules for outbound messages: quiet hours, the cap period, prices, templates and stop words.

No database or network here, so every rule is unit-tested.
"""

import re
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

KARACHI = ZoneInfo("Asia/Karachi")
QUIET_FROM_HOUR = 22  # 10 pm
QUIET_UNTIL_HOUR = 9  # 9 am

CRORE = 10_000_000
LAC = 100_000

_PLACEHOLDER = re.compile(r"\{\{\s*([a-z0-9_]+)\s*\}\}")


def in_quiet_hours(now: datetime, enabled: bool = True) -> bool:
    """True between 10 pm and 9 am Karachi time, when no outreach message may go out."""
    if not enabled:
        return False
    hour = now.astimezone(KARACHI).hour
    return hour >= QUIET_FROM_HOUR or hour < QUIET_UNTIL_HOUR


def month_start(now: datetime) -> datetime:
    """Start of the cap period: the calendar month in UTC (the admin Contacts list counts the same way)."""
    now = now.astimezone(UTC)
    return datetime(now.year, now.month, 1, tzinfo=UTC)


def karachi_day_start(now: datetime) -> datetime:
    """Midnight Karachi time of `now`'s day, for the daily send limit."""
    local = now.astimezone(KARACHI)
    return local.replace(hour=0, minute=0, second=0, microsecond=0)


def _one_decimal(n: int, unit: int) -> str:
    tenths = (n * 10 + unit // 2) // unit
    whole, frac = divmod(tenths, 10)
    return f"{whole}" if frac == 0 else f"{whole}.{frac}"


def group_pk(n: int) -> str:
    """Pakistani digit grouping: 2400000 -> "24,00,000"."""
    s = str(abs(int(n)))
    if len(s) > 3:
        head, last3 = s[:-3], s[-3:]
        head = re.sub(r"\B(?=(\d{2})+(?!\d))", ",", head)
        s = f"{head},{last3}"
    return ("-" if n < 0 else "") + s


def format_pkr(n: int | None) -> str:
    """Same wording as the website: ≥ 1 crore "3.1 Cr", ≥ 1 lac "85 Lac", else "PKR 45,000"."""
    if n is None:
        return ""
    n = int(n)
    if n >= CRORE:
        return f"{_one_decimal(n, CRORE)} Cr"
    if n >= LAC:
        return f"{_one_decimal(n, LAC)} Lac"
    return f"PKR {group_pk(n)}"


def placeholders(body: str) -> list[str]:
    """Placeholder names in the order they first appear: the Cloud API template's parameters."""
    seen: list[str] = []
    for name in _PLACEHOLDER.findall(body):
        if name not in seen:
            seen.append(name)
    return seen


def render(body: str, values: dict[str, str | None]) -> str:
    """Fills {{placeholders}}; a missing value leaves no gap ("Hello {{buyer_name}}!" -> "Hello!"), and a
    line that held nothing else (the link) goes with it."""
    def fill(line: str) -> str:
        return _PLACEHOLDER.sub(lambda m: str(values.get(m.group(1)) or ""), line)

    lines = [(line, fill(line)) for line in body.split("\n")]
    text = "\n".join(filled for line, filled in lines if filled.strip() or not line.strip())
    text = re.sub(r"[ \t]+([,.!?])", r"\1", text)  # "Hello !" -> "Hello!"
    text = re.sub(r"([,])(?=[,.!?])", "", text)  # "Hello,!" -> "Hello!"
    return re.sub(r"[ \t]{2,}", " ", text).strip()


def wa_recipient(local_phone: str) -> str:
    """"03001234567" -> "923001234567": what the Cloud API wants."""
    digits = re.sub(r"\D", "", local_phone)
    return "92" + digits[1:] if digits.startswith("0") else digits


# WhatsApp only lets a business send free text within 24 hours of the person's last message;
# outside that window the Cloud API needs an approved template.
SERVICE_WINDOW_HOURS = 24


def in_service_window(last_inbound: datetime | None, now: datetime) -> bool:
    return last_inbound is not None and (now - last_inbound).total_seconds() < SERVICE_WINDOW_HOURS * 3600


# Fast path of the reply classifier (SPEC_00 4.5): these mean "stop", in English and Roman Urdu.
# A bare "stop" only counts in a short reply ("STOP", "stop pls"), so "can I stop by?" goes to the model.
STOP_WORDS = ("stop", "unsubscribe")
STOP_PHRASES = (
    "band karo", "band kro", "band karein", "mat bhejo", "mat bhejein", "mat bhejna", "message mat karo",
    "msg mat karo", "msg na karo", "dobara mat", "remove my number", "don't message", "dont message",
    "do not message", "do not contact", "stop messaging", "stop sending",
)
SHORT_REPLY_WORDS = 4


def _any(words: tuple[str, ...], text: str) -> bool:
    return bool(re.search(r"(?<![a-z])(" + "|".join(re.escape(w) for w in words) + r")(?![a-z])", text))


def is_stop_request(text: str) -> bool:
    """A reply that asks us to stop, recognised without calling the model."""
    t = re.sub(r"\s+", " ", (text or "").lower()).strip()
    if not t:
        return False
    return _any(STOP_PHRASES, t) or (len(t.split(" ")) <= SHORT_REPLY_WORDS and _any(STOP_WORDS, t))
