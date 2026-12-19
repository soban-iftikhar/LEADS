"""Gemini in the outreach loop: writes first messages, reads replies, answers buyers' questions.

Every answer is JSON checked against a schema and then validated here; anything unusable returns
None and the caller falls back (the template as written, or a person in the Replies inbox). Facts
come only from the listing we pass in: the prompts forbid inventing any.
"""

import json
import logging
from collections.abc import Callable
from dataclasses import dataclass
from functools import lru_cache

from leads.apikeys import stored_key
from leads.settings import get_settings

log = logging.getLogger(__name__)

TIMEOUT_MS = 20_000
MAX_MESSAGE_CHARS = 700

# (system, prompt, schema, temperature) -> parsed JSON, or None on any failure
Generate = Callable[[str, str, dict, float], dict | None]


# Room for the model's own thinking as well as the JSON: thinking models count it in this limit,
# and a small one can cut the JSON off, which callers then treat as no answer.
MAX_OUTPUT_TOKENS = 4096


def _sdk_generate(api_key: str, model: str) -> Generate:
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key, http_options=types.HttpOptions(timeout=TIMEOUT_MS))

    def generate(system: str, prompt: str, schema: dict, temperature: float) -> dict | None:
        try:
            r = client.models.generate_content(
                model=model, contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system, temperature=temperature, max_output_tokens=MAX_OUTPUT_TOKENS,
                    response_mime_type="application/json", response_json_schema=schema))
            return json.loads((r.text or "").strip())
        except Exception as e:  # noqa: BLE001 - AI trouble must never stop outreach; callers fall back
            log.warning("gemini call failed: %s", str(e)[:300])
            return None

    return generate


@lru_cache(maxsize=4)
def _client(api_key: str, model: str) -> Generate:
    return _sdk_generate(api_key, model)


def default_generate() -> Generate | None:
    """The configured Gemini model: the key saved in Settings > API keys, else GEMINI_API_KEY. None without either."""
    s = get_settings()
    key = stored_key("gemini") or s.gemini_api_key
    return _client(key, s.gemini_model) if key else None


def model_name() -> str:
    return get_settings().gemini_model


SYSTEM = (
    "You work for LEADS, a property platform in Islamabad and Rawalpindi, Pakistan. You message people on "
    "WhatsApp about properties for sale. Be brief, polite and natural, like a helpful local agent. "
    "Use only the facts you are given; never invent prices, sizes, rooms, amenities, places or promises. "
    "Never share the owner's name or number. Write in the language and script the person uses: "
    "Roman Urdu (Urdu in Latin letters) or English."
)


# --- first message about a property ----------------------------------------------------------

FIRST_TOUCH_SCHEMA = {"type": "object", "properties": {"message": {"type": "string"}}, "required": ["message"]}


def clean_message(text: object) -> str | None:
    """A message we can send: non-empty, not too long, no leftover {{placeholders}}."""
    if not isinstance(text, str):
        return None
    t = text.strip()
    if not t or len(t) > MAX_MESSAGE_CHARS or "{{" in t or "}}" in t:
        return None
    return t


AUDIENCES = {
    "buyer": ("a possible buyer of this property", "mention the price and area, and end by asking if they are interested. "
              "Include the link if one is given."),
    "seller": ("the owner who advertised this property on a property portal",
               "say we can find serious buyers for it on LEADS, and keep the sentence that says what happens if they "
               "agree: we put this property on LEADS with the details and photos of their ad. End by asking for a yes. "
               "Don't mention any fee or promise a sale."),
}


def write_first_touch(generate: Generate | None, base: str, facts: dict, name: str | None, to: str = "buyer") -> str | None:
    """A personal version of the template text `base`: same language, same offer. None = send `base` as it is."""
    if not generate:
        return None
    who, ask = AUDIENCES[to]
    prompt = (
        f"Rewrite this WhatsApp message to {who} so it reads personal and natural. Keep its language and "
        f"meaning and keep it under 60 words; {ask}\n\n"
        f"Message: {base}\nTheir name: {name or 'unknown (no name)'}\n"
        f"Property facts: {json.dumps(facts, ensure_ascii=False, default=str)}\n\nAnswer as JSON: {{\"message\": string}}"
    )
    out = generate(SYSTEM, prompt, FIRST_TOUCH_SCHEMA, 0.6)
    return clean_message((out or {}).get("message"))


# --- reading a reply (SPEC_00 4.5) ---------------------------------------------------------------

INTENTS = ("INTERESTED", "NOT_INTERESTED", "QUESTION", "STOP", "ANGRY", "OTHER")

CLASSIFY_SCHEMA = {
    "type": "object",
    "properties": {
        "intent": {"type": "string", "enum": list(INTENTS)},
        "confidence": {"type": "number"},
        "extracted": {
            "type": "object",
            "properties": {
                "budget_min_pkr": {"type": ["integer", "null"]},
                "budget_max_pkr": {"type": ["integer", "null"]},
                "timeline": {"type": ["string", "null"]},
                "area": {"type": ["string", "null"]},
            },
        },
    },
    "required": ["intent", "confidence"],
}


@dataclass(frozen=True)
class Reading:
    intent: str
    confidence: float
    budget_min_pkr: int | None = None
    budget_max_pkr: int | None = None
    timeline: str | None = None
    area: str | None = None


def _money(v: object) -> int | None:
    return int(v) if isinstance(v, int | float) and not isinstance(v, bool) and 0 < v < 10**12 else None


def _short(v: object, n: int = 120) -> str | None:
    return (v.strip()[:n] or None) if isinstance(v, str) else None


def parse_reading(out: dict | None) -> Reading | None:
    if not isinstance(out, dict) or out.get("intent") not in INTENTS:
        return None
    conf = out.get("confidence")
    if not isinstance(conf, int | float) or isinstance(conf, bool):
        return None
    ex = out.get("extracted") if isinstance(out.get("extracted"), dict) else {}
    lo, hi = _money(ex.get("budget_min_pkr")), _money(ex.get("budget_max_pkr"))
    if lo and hi and lo > hi:
        lo, hi = hi, lo
    return Reading(out["intent"], max(0.0, min(1.0, float(conf))), lo, hi, _short(ex.get("timeline")), _short(ex.get("area")))


def classify_reply(generate: Generate | None, reply: str, our_message: str | None, property_title: str | None) -> Reading | None:
    if not generate:
        return None
    prompt = (
        "Read this WhatsApp reply to our message about a property and say what it means.\n"
        "intent: INTERESTED (wants it, wants to visit or talk, asks to be called), QUESTION (asks something "
        "about the property before deciding), NOT_INTERESTED (no, already bought, too expensive), STOP (asks "
        "us to stop messaging), ANGRY (abusive or upset about being messaged), OTHER (anything else, e.g. "
        "'later', 'who is this', a greeting).\n"
        "confidence: 0 to 1, how sure you are.\n"
        "extracted: budget in PKR (1 lakh/lac = 100000, 1 crore/cr = 10000000), timeline and area, only if "
        "the reply says them; else null.\n\n"
        f"Our message: {our_message or '(unknown)'}\nProperty: {property_title or '(unknown)'}\nTheir reply: {reply}\n\n"
        "Answer as JSON."
    )
    return parse_reading(generate(SYSTEM, prompt, CLASSIFY_SCHEMA, 0.0))


# --- answering a question --------------------------------------------------------------------

ANSWER_SCHEMA = {
    "type": "object",
    "properties": {"can_answer": {"type": "boolean"}, "message": {"type": "string"}},
    "required": ["can_answer", "message"],
}


def answer_question(generate: Generate | None, question: str, thread: list[tuple[str, str]], facts: dict) -> str | None:
    """A reply that answers the buyer from the listing's facts. None when the facts don't hold the answer:
    then a person answers instead of the AI guessing."""
    if not generate:
        return None
    history = "\n".join(f"{'Us' if who == 'OUT' else 'Them'}: {text}" for who, text in thread[-8:])
    prompt = (
        "A possible buyer asked a question on WhatsApp. Answer it in 1 to 3 short sentences using ONLY the "
        "property facts. If the facts don't contain the answer, set can_answer to false. End by asking if they "
        "would like the owner to call them.\n\n"
        f"Property facts: {json.dumps(facts, ensure_ascii=False, default=str)}\n"
        f"Conversation so far:\n{history}\nTheir question: {question}\n\nAnswer as JSON."
    )
    out = generate(SYSTEM, prompt, ANSWER_SCHEMA, 0.3) or {}
    return clean_message(out.get("message")) if out.get("can_answer") is True else None
