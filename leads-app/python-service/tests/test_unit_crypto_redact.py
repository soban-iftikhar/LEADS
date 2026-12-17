"""Unit tests: phone normalisation, hashing, encryption (leads.crypto) and payload redaction (leads.redact)."""

import base64

import pytest
from cryptography.exceptions import InvalidTag

from leads import crypto
from leads.redact import EMAIL_MARK, PHONE_MARK, redact
from tests.conftest import TEST_ENC_KEY, TEST_PEPPER

pytestmark = pytest.mark.unit

OTHER_KEY = base64.b64encode(bytes(range(64, 96))).decode()


# --- normalize_phone ---------------------------------------------------------------

NORMALIZE_PHONE_ACCEPTS_PAKISTANI_MOBILES_CASES = [
    "03001234567",
    "0300-1234567",
    "0300 123 4567",
    "+92 300 1234567",
    "+923001234567",
    "923001234567",
    "00923001234567",
    "3001234567",
    3001234567,
    "(0300) 123-4567",
]


def test_normalize_phone_accepts_pakistani_mobiles():
    for raw in NORMALIZE_PHONE_ACCEPTS_PAKISTANI_MOBILES_CASES:
        assert crypto.normalize_phone(raw) == "03001234567"


NORMALIZE_PHONE_REJECTS_NON_MOBILES_CASES = [
    None,
    "",
    "051-1234567",          # landline
    "0300123456",           # too short
    "030012345678",         # too long
    "04212345678",          # not a mobile prefix
    "hello",
    "92300123456",          # 92 prefix with wrong length
]


def test_normalize_phone_rejects_non_mobiles():
    for raw in NORMALIZE_PHONE_REJECTS_NON_MOBILES_CASES:
        assert crypto.normalize_phone(raw) is None


# --- hash_phone -------------------------------------------------------------------

def test_hash_is_hex_sha256():
    h = crypto.hash_phone("03001234567", TEST_PEPPER)
    assert len(h) == 64 and int(h, 16) >= 0


def test_hash_is_deterministic():
    assert crypto.hash_phone("03001234567", TEST_PEPPER) == crypto.hash_phone("03001234567", TEST_PEPPER)


def test_hash_differs_per_number():
    assert crypto.hash_phone("03001234567", TEST_PEPPER) != crypto.hash_phone("03001234568", TEST_PEPPER)


def test_hash_differs_per_pepper():
    assert crypto.hash_phone("03001234567", TEST_PEPPER) != crypto.hash_phone("03001234567", OTHER_KEY)


# --- encrypt / decrypt --------------------------------------------------------------

def test_encrypt_decrypt_round_trip():
    token = crypto.encrypt_phone("03001234567", TEST_ENC_KEY)
    assert crypto.decrypt_phone(token, TEST_ENC_KEY) == "03001234567"


def test_encrypt_uses_random_iv():
    a = crypto.encrypt_phone("03001234567", TEST_ENC_KEY)
    b = crypto.encrypt_phone("03001234567", TEST_ENC_KEY)
    assert a != b


def test_encrypt_with_fixed_iv_is_deterministic():
    iv = bytes(12)
    assert crypto.encrypt_phone("03001234567", TEST_ENC_KEY, iv) == crypto.encrypt_phone("03001234567", TEST_ENC_KEY, iv)


def test_encrypted_layout_is_iv_tag_ciphertext():
    blob = base64.b64decode(crypto.encrypt_phone("03001234567", TEST_ENC_KEY, bytes(12)))
    assert blob[:12] == bytes(12)
    assert len(blob) == crypto.IV_LEN + crypto.TAG_LEN + len("03001234567")


def test_ciphertext_does_not_contain_plaintext():
    token = crypto.encrypt_phone("03001234567", TEST_ENC_KEY)
    assert b"03001234567" not in base64.b64decode(token)


def test_decrypt_with_wrong_key_fails():
    token = crypto.encrypt_phone("03001234567", TEST_ENC_KEY)
    with pytest.raises(InvalidTag):
        crypto.decrypt_phone(token, OTHER_KEY)


def test_decrypt_tampered_token_fails():
    blob = bytearray(base64.b64decode(crypto.encrypt_phone("03001234567", TEST_ENC_KEY)))
    blob[-1] ^= 0x01
    with pytest.raises(InvalidTag):
        crypto.decrypt_phone(base64.b64encode(bytes(blob)).decode(), TEST_ENC_KEY)


# --- protect_phone --------------------------------------------------------------------

def test_protect_phone_returns_hash_and_ciphertext():
    h, enc = crypto.protect_phone("+92 300 1234567", TEST_PEPPER, TEST_ENC_KEY)
    assert h == crypto.hash_phone("03001234567", TEST_PEPPER)
    assert crypto.decrypt_phone(enc, TEST_ENC_KEY) == "03001234567"


PROTECT_PHONE_NON_MOBILE_GIVES_NOTHING_CASES = [None, "", "051-1234567"]


def test_protect_phone_non_mobile_gives_nothing():
    for raw in PROTECT_PHONE_NON_MOBILE_GIVES_NOTHING_CASES:
        assert crypto.protect_phone(raw, TEST_PEPPER, TEST_ENC_KEY) == (None, None)


def test_protect_phone_same_hash_for_different_formats():
    a, _ = crypto.protect_phone("0300-1234567", TEST_PEPPER, TEST_ENC_KEY)
    b, _ = crypto.protect_phone("923001234567", TEST_PEPPER, TEST_ENC_KEY)
    assert a == b


# --- redact ------------------------------------------------------------------------------

REDACT_PHONE_IN_FREE_TEXT_CASES = [
    "Call 0300-1234567 now",
    "Call +92 300 1234567 now",
    "Call 03001234567 now",
    "whatsapp 3001234567",
]


def test_redact_phone_in_free_text():
    for text in REDACT_PHONE_IN_FREE_TEXT_CASES:
        out = redact(text)
        assert PHONE_MARK in out and "1234567" not in out


def test_redact_email_in_free_text():
    assert redact("mail me at someone@example.com") == f"mail me at {EMAIL_MARK}"


@pytest.mark.parametrize("key", ["phone", "mobileNumber", "whatsapp", "Fax", "contact_phone"])
def test_redact_phone_keys_replace_whole_value(key):
    assert redact({key: "+92-300-123 45 67 ext"}) == {key: PHONE_MARK}


def test_redact_phone_key_with_short_value_kept():
    assert redact({"phone": "n/a"}) == {"phone": "n/a"}


def test_redact_integer_phone_under_phone_key():
    assert redact({"mobile": 923001234567}) == {"mobile": PHONE_MARK}


def test_redact_small_integer_under_phone_key_kept():
    assert redact({"phoneCount": 3}) == {"phoneCount": 3}


def test_redact_integer_under_other_key_kept():
    assert redact({"price": 923001234567}) == {"price": 923001234567}


def test_redact_email_key():
    assert redact({"email": "a@b.co"}) == {"email": EMAIL_MARK}


def test_redact_nested_structures():
    payload = {"detail": {"contacts": [{"mobile": "03001234567"}, {"note": "ring 0300 1234567"}]}}
    out = redact(payload)
    assert out["detail"]["contacts"][0]["mobile"] == PHONE_MARK
    assert PHONE_MARK in out["detail"]["contacts"][1]["note"]


def test_redact_list_inherits_parent_key():
    assert redact({"mobileNumbers": ["03001234567", "03111234567"]}) == {"mobileNumbers": [PHONE_MARK, PHONE_MARK]}


REDACT_LEAVES_HARMLESS_VALUES_CASES = [None, True, 3.5, "plain text", 42]


def test_redact_leaves_harmless_values():
    for value in REDACT_LEAVES_HARMLESS_VALUES_CASES:
        assert redact({"x": value}) == {"x": value}


def test_redact_does_not_mutate_input():
    payload = {"phone": "03001234567"}
    redact(payload)
    assert payload == {"phone": "03001234567"}


def test_redact_email_inside_list_of_notes():
    assert redact({"notes": ["write to a.b@site.pk", "ok"]}) == {"notes": [EMAIL_MARK.join(["write to ", ""]), "ok"]}
