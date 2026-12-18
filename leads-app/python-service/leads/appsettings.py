"""Typed reads of config.app_settings: values an admin changes in Settings > General without a deploy.

Same keys, ranges and fallbacks as the web app (src/server/modules/settings/service.ts), so both
sides always agree. A missing or malformed value falls back to its default.
"""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from psycopg import Connection


def _int_in(lo: int, hi: int) -> Callable[[Any], bool]:
    return lambda v: isinstance(v, int) and not isinstance(v, bool) and lo <= v <= hi


_RULES: dict[str, tuple[Any, Callable[[Any], bool]]] = {
    # one MessageChannel, picked here (project rule 9)
    "whatsapp.channel": ("WA_API", lambda v: v in ("WA_API", "WA_LINK")),
    # most different properties one buyer is sent per calendar month (DR-13)
    "outreach.buyer_monthly_cap": (3, _int_in(1, 20)),
    # below this confidence a person checks the reply (SPEC_00 4.5)
    "outreach.ai_threshold_pct": (75, _int_in(50, 99)),
    # no messages 10 pm – 9 am Karachi time
    "outreach.quiet_hours": (True, lambda v: isinstance(v, bool)),
    # missed leads are paid back after this many days (DR-11)
    "orders.delivery_days": (60, _int_in(7, 180)),
}


def parse(key: str, raw: Any) -> Any:
    """The stored value when it is valid for `key`, else the default."""
    fallback, valid = _RULES[key]
    return raw if raw is not None and valid(raw) else fallback


def read(conn: Connection, key: str) -> Any:
    row = conn.execute("SELECT value FROM config.app_settings WHERE key = %s", (key,)).fetchone()
    return parse(key, row[0] if row else None)


@dataclass(frozen=True)
class Outreach:
    channel: str
    buyer_cap: int
    ai_threshold: float  # 0..1
    quiet_hours: bool


def outreach(conn: Connection) -> Outreach:
    return Outreach(
        channel=read(conn, "whatsapp.channel"),
        buyer_cap=read(conn, "outreach.buyer_monthly_cap"),
        ai_threshold=read(conn, "outreach.ai_threshold_pct") / 100,
        quiet_hours=read(conn, "outreach.quiet_hours"),
    )
