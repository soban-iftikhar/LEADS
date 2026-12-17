"""Unit tests: pure value parsers in leads_scraper.parsing."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest

from leads_scraper import parsing as p

pytestmark = pytest.mark.unit

NOW = datetime(2026, 11, 10, 21, 0, tzinfo=UTC)


# --- parse_price ---------------------------------------------------------------

PARSE_PRICE_VALID_CASES = [
    ("1.85 Crore", 18_500_000),
    ("2 crore", 20_000_000),
    ("3.5 Cr", 35_000_000),
    ("85 Lakh", 8_500_000),
    ("85 Lac", 8_500_000),
    ("12.5 lacs", 1_250_000),
    ("40 lakhs", 4_000_000),
    ("1 Arab", 1_000_000_000),
    ("50 Thousand", 50_000),
    ("45 K", 45_000),
    ("PKR 1,50,000", 150_000),
    ("Rs. 24,450,000", 24_450_000),
    (24_450_000, 24_450_000),
    (18500000.9, 18_500_000),
    (Decimal("7500000"), 7_500_000),
]


def test_parse_price_valid():
    for raw, expected in PARSE_PRICE_VALID_CASES:
        assert p.parse_price(raw) == expected


PARSE_PRICE_RETURNS_NONE_FOR_ABSENT_OR_NON_POSITIVE_CASES = [None, "", "   ", True, False, 0, -5, "0", "Call for price", "-"]


def test_parse_price_returns_none_for_absent_or_non_positive():
    for raw in PARSE_PRICE_RETURNS_NONE_FOR_ABSENT_OR_NON_POSITIVE_CASES:
        assert p.parse_price(raw) is None


def test_parse_price_rounds_half_up():
    assert p.parse_price("1.000005 crore") == 10_000_050


# --- normalize_unit / parse_size ----------------------------------------------

NORMALIZE_UNIT_CASES = [
    ("Marla", "marla"),
    ("KANAL", "kanal"),
    ("sqft", "sqft"),
    ("Sq. Ft.", "sqft"),
    ("square feet", "sqft"),
    ("sqfeet", "sqft"),
    ("Sq. Yd.", "sqyd"),
    ("square yards", "sqyd"),
    ("gaz", "sqyd"),
    ("sqm", "sqm"),
    ("square meters", "sqm"),
    ("m²", "sqm"),
    ("acre", None),
    ("", None),
    (None, None),
]


def test_normalize_unit():
    for unit, expected in NORMALIZE_UNIT_CASES:
        assert p.normalize_unit(unit) == expected


PARSE_SIZE_VALID_CASES = [
    ("5 Marla", None, (Decimal("5"), "marla")),
    ("1 Kanal", None, (Decimal("1"), "kanal")),
    ("1,250 sqft", None, (Decimal("1250"), "sqft")),
    (7, "sqfeet", (Decimal("7"), "sqft")),
    (10.5, "Marla", (Decimal("10.5"), "marla")),
    ("12", "kanal", (Decimal("12"), "kanal")),
    ("200", None, (Decimal("200"), None)),
]


def test_parse_size_valid():
    for value, unit, expected in PARSE_SIZE_VALID_CASES:
        assert p.parse_size(value, unit) == expected


PARSE_SIZE_ABSENT_OR_NON_POSITIVE_CASES = [None, "", "0 marla", 0, -3, "no size"]


def test_parse_size_absent_or_non_positive():
    for value in PARSE_SIZE_ABSENT_OR_NON_POSITIVE_CASES:
        assert p.parse_size(value, "marla") == (None, None)


def test_parse_size_explicit_unit_beats_text_unit():
    assert p.parse_size("5 marla", "kanal") == (Decimal("5"), "kanal")


# --- to_sqft --------------------------------------------------------------------

TO_SQFT_DEFAULT_FACTORS_CASES = [
    (Decimal("1"), "sqft", Decimal("1.00")),
    (Decimal("5"), "marla", Decimal("1125.00")),
    (Decimal("1"), "kanal", Decimal("4500.00")),
    (Decimal("100"), "sqyd", Decimal("900.00")),
    (Decimal("100"), "sqm", Decimal("1076.39")),
]


def test_to_sqft_default_factors():
    for value, unit, expected in TO_SQFT_DEFAULT_FACTORS_CASES:
        assert p.to_sqft(value, unit) == expected


def test_to_sqft_uses_configured_marla_size():
    assert p.to_sqft(Decimal("1"), "marla", marla_sqft=272.25) == Decimal("272.25")


def test_to_sqft_kanal_follows_configured_marla_count():
    assert p.to_sqft(Decimal("1"), "kanal", marla_sqft=225, kanal_marla=16) == Decimal("3600.00")


TO_SQFT_UNKNOWN_RETURNS_NONE_CASES = [(None, "marla"), (Decimal("5"), None), (Decimal("5"), "acre")]


def test_to_sqft_unknown_returns_none():
    for value, unit in TO_SQFT_UNKNOWN_RETURNS_NONE_CASES:
        assert p.to_sqft(value, unit) is None


# --- parse_listed_at ---------------------------------------------------------------

def test_listed_at_epoch_seconds_is_exact():
    ts = datetime(2026, 11, 1, tzinfo=UTC).timestamp()
    assert p.parse_listed_at(ts, NOW) == (datetime(2026, 11, 1, tzinfo=UTC), p.EXACT, True)


def test_listed_at_epoch_milliseconds_is_detected():
    ms = int(datetime(2026, 11, 1, tzinfo=UTC).timestamp() * 1000)
    assert p.parse_listed_at(ms, NOW)[0] == datetime(2026, 11, 1, tzinfo=UTC)


def test_listed_at_epoch_as_string():
    s = str(int(datetime(2026, 10, 5, tzinfo=UTC).timestamp()))
    listed, precision, ok = p.parse_listed_at(s, NOW)
    assert listed == datetime(2026, 10, 5, tzinfo=UTC) and precision == p.EXACT and ok


def test_listed_at_iso_with_z():
    assert p.parse_listed_at("2026-11-01T10:00:00Z", NOW)[0] == datetime(2026, 11, 1, 10, tzinfo=UTC)


def test_listed_at_iso_with_seven_fraction_digits():
    listed, precision, ok = p.parse_listed_at("2026-11-01T10:00:00.1234567Z", NOW)
    assert ok and precision == p.EXACT and listed.microsecond == 123456


def test_listed_at_iso_offset_converted_to_utc():
    listed = p.parse_listed_at("2026-11-01T10:00:00+05:00", NOW)[0]
    assert listed == datetime(2026, 11, 1, 5, tzinfo=UTC)


def test_listed_at_naive_iso_treated_as_utc():
    assert p.parse_listed_at("2026-11-01T10:00:00", NOW)[0].tzinfo == UTC


@pytest.mark.parametrize("text, delta", [
    ("3 hours ago", timedelta(hours=3)),
    ("an hour ago", timedelta(hours=1)),
    ("a day ago", timedelta(days=1)),
    ("2 days ago", timedelta(days=2)),
    ("1 week ago", timedelta(weeks=1)),
    ("5 mins ago", timedelta(minutes=5)),
    ("2 months ago", timedelta(days=60)),
    ("one year ago", timedelta(days=365)),
    ("yesterday", timedelta(days=1)),
    ("just now", timedelta(0)),
    ("Today", timedelta(0)),
])
def test_listed_at_relative_text_is_estimated(text, delta):
    listed, precision, ok = p.parse_listed_at(text, NOW)
    assert listed == NOW - delta and precision == p.ESTIMATED and ok


LISTED_AT_UNPARSEABLE_FALLS_BACK_TO_SCRAPED_AT_CASES = [None, "", True, "sometime", -10, 0]


def test_listed_at_unparseable_falls_back_to_scraped_at():
    for raw in LISTED_AT_UNPARSEABLE_FALLS_BACK_TO_SCRAPED_AT_CASES:
        assert p.parse_listed_at(raw, NOW) == (NOW, p.ESTIMATED, False)


def test_listed_at_naive_scraped_at_gets_utc():
    naive = datetime(2026, 11, 10, 21, 0)
    assert p.parse_listed_at(None, naive)[0].tzinfo == UTC


# --- parse_int / clean_text / to_bool ----------------------------------------------

PARSE_INT_CASES = [
    (3, False, 3),
    (3.9, False, 3),
    ("4 Beds", False, 4),
    ("10+", False, 10),
    (0, False, 0),
    (0, True, None),
    ("0", True, None),
    (None, False, None),
    (True, False, None),
    ("none", False, None),
]


def test_parse_int():
    for value, zero_null, expected in PARSE_INT_CASES:
        assert p.parse_int(value, zero_is_null=zero_null) == expected


CLEAN_TEXT_CASES = [
    ("  hello   world \n", "hello world"),
    ("\t\n ", None),
    (None, None),
    (123, "123"),
    ("single", "single"),
]


def test_clean_text():
    for value, expected in CLEAN_TEXT_CASES:
        assert p.clean_text(value) == expected


TO_BOOL_CASES = [
    ("Yes", True), ("true", True), ("1", True), ("y", True), (True, True),
    ("No", False), ("false", False), ("0", False), ("n", False), (False, False),
    ("maybe", None), ("", None), (None, None),
]


def test_to_bool():
    for value, expected in TO_BOOL_CASES:
        assert p.to_bool(value) is expected


# --- epoch_to_dt / iso_to_dt ---------------------------------------------------------

def test_epoch_to_dt_valid():
    assert p.epoch_to_dt(1_794_200_595) == datetime.fromtimestamp(1_794_200_595, tz=UTC)


EPOCH_TO_DT_INVALID_CASES = [None, "", 0, "abc"]


def test_epoch_to_dt_invalid():
    for value in EPOCH_TO_DT_INVALID_CASES:
        assert p.epoch_to_dt(value) is None


def test_iso_to_dt_valid_and_aware():
    dt = p.iso_to_dt("2025-01-02T03:04:05+00:00")
    assert dt == datetime(2025, 1, 2, 3, 4, 5, tzinfo=UTC)


ISO_TO_DT_INVALID_CASES = [None, "", "not a date"]


def test_iso_to_dt_invalid():
    for value in ISO_TO_DT_INVALID_CASES:
        assert p.iso_to_dt(value) is None
