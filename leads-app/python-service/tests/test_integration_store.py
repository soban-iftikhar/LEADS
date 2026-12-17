"""Integration tests: scraped records -> portal, master, contacts and events tables (leads_scraper.store)."""

import copy
import json
from datetime import timedelta

import pytest

from leads.crypto import decrypt_phone
from leads_scraper.pipelines import CleaningPipeline
from leads_scraper.store import BatchResult, write_batch
from tests.conftest import PORTALS, SCRAPED_AT, TEST_ENC_KEY, ctx_for, load_fixtures
from tests.db_seed import scalar

pytestmark = pytest.mark.integration


def records(portal, spider, scraped_at=SCRAPED_AT, mutate=None):
    out = []
    for _, payload in load_fixtures(portal):
        payload = copy.deepcopy(payload)
        if mutate:
            mutate(payload)
        item = {"platform": portal, "payload": payload, "ctx": ctx_for(portal, payload, scraped_at)}
        out.append(CleaningPipeline().process_item(item, spider))
    return out


@pytest.mark.parametrize("portal", PORTALS)
def test_each_portal_writes_portal_rows(db, spider, portal):
    res = write_batch(db, records(portal, spider))
    assert res.new == 3 and not res.failed
    assert scalar(db, f"SELECT count(*) FROM {portal}.listings") == 3


@pytest.mark.parametrize("portal", PORTALS)
def test_master_rows_match_accepted_records(db, spider, portal):
    res = write_batch(db, records(portal, spider))
    assert res.master + res.rejected == 3
    assert scalar(db, "SELECT count(*) FROM master.listings WHERE platform = %s", (portal,)) == res.master


def test_empty_batch_does_nothing(db):
    assert write_batch(db, []) == BatchResult()


def test_contacts_store_only_encrypted_phone(db, spider):
    write_batch(db, records("graana", spider))
    with db.connection() as conn:
        rows = conn.execute("SELECT phone_enc, first_source::text FROM app.contacts").fetchall()
    assert rows and all(src == "PORTAL_SELLER" for _, src in rows)
    assert all(decrypt_phone(enc, TEST_ENC_KEY).startswith("03") for enc, _ in rows)


def test_listing_rows_never_hold_plaintext_phone(db, spider):
    write_batch(db, records("graana", spider))
    with db.connection() as conn:
        phones = [decrypt_phone(e, TEST_ENC_KEY) for (e,) in conn.execute("SELECT phone_enc FROM app.contacts")]
        raw = json.dumps([r[0] for r in conn.execute("SELECT raw FROM graana.listings").fetchall()])
    assert all(p not in raw and p[1:] not in raw for p in phones)


def test_contact_purge_date_is_60_days_after_scrape(db, spider):
    write_batch(db, records("graana", spider)[:1], purge_days=60)
    assert scalar(db, "SELECT purge_at FROM app.contacts") == SCRAPED_AT + timedelta(days=60)


def test_contact_purge_date_moves_forward_on_resighting(db, spider):
    write_batch(db, records("graana", spider)[:1])
    later = SCRAPED_AT + timedelta(days=10)
    write_batch(db, records("graana", spider, scraped_at=later)[:1])
    assert scalar(db, "SELECT purge_at FROM app.contacts") == later + timedelta(days=60)


def test_contact_never_purged_stays_unpurged(db, spider):
    write_batch(db, records("graana", spider)[:1])
    with db.connection() as conn:
        conn.execute("UPDATE app.contacts SET purge_at = NULL")
    write_batch(db, records("graana", spider, scraped_at=SCRAPED_AT + timedelta(days=1))[:1])
    assert scalar(db, "SELECT purge_at FROM app.contacts") is None


def test_buyer_pool_link_created_for_master_rows(db, spider):
    res = write_batch(db, records("graana", spider))
    assert scalar(db, "SELECT count(*) FROM intel.seller_contact_links") == min(res.master, res.contacts)


def test_missing_phone_on_update_keeps_existing_contact(db, spider):
    write_batch(db, records("graana", spider)[:1])
    before = scalar(db, "SELECT contact_id FROM graana.listings")

    def no_phone(p):
        p["detail"]["phone"] = None

    write_batch(db, records("graana", spider, SCRAPED_AT + timedelta(hours=1), no_phone)[:1])
    assert before is not None and scalar(db, "SELECT contact_id FROM graana.listings") == before


def test_title_edit_records_edit_event(db, spider):
    write_batch(db, records("graana", spider))

    def retitle(p):
        p["detail"]["customTitle"] = "Completely new title"

    res = write_batch(db, records("graana", spider, SCRAPED_AT + timedelta(hours=1), retitle))
    assert res.events == 3
    assert scalar(db, "SELECT count(*) FROM master.listing_events WHERE type = 'EDIT'") == 3


def test_price_event_holds_old_and_new_price(db, spider):
    write_batch(db, records("olx", spider)[:1])
    old = scalar(db, "SELECT price_pkr FROM olx.listings")

    def bump(p):
        p["detail"]["extraFields"]["price"] = old + 500_000

    write_batch(db, records("olx", spider, SCRAPED_AT + timedelta(hours=1), bump)[:1])
    with db.connection() as conn:
        o, n = conn.execute("SELECT old->>'price_pkr', new->>'price_pkr' FROM master.listing_events").fetchone()
    assert int(o) == old and int(n) == old + 500_000


def test_exited_listing_seen_again_is_active(db, spider):
    write_batch(db, records("zameen", spider)[:1])
    with db.connection() as conn:
        conn.execute("UPDATE zameen.listings SET status = 'exited', exited_at = now()")
        conn.execute("UPDATE master.listings SET status = 'exited', exited_at = now()")
    write_batch(db, records("zameen", spider, SCRAPED_AT + timedelta(days=1))[:1])
    assert scalar(db, "SELECT status FROM zameen.listings") == "active"
    assert scalar(db, "SELECT status FROM master.listings") == "active"
    assert scalar(db, "SELECT exited_at FROM master.listings") is None


def test_bad_row_does_not_lose_the_batch(db, spider):
    recs = records("zameen", spider)
    recs[1] = {**recs[1], "category": "x" * 10_000, "listed_at_precision": None}  # violates NOT NULL
    res = write_batch(db, recs)
    assert len(res.failed) == 1 and res.new == 2
    assert scalar(db, "SELECT count(*) FROM zameen.listings") == 2


def test_rejected_record_keeps_reason(db, spider):
    def no_size(p):
        p["detail"]["size"] = None

    res = write_batch(db, records("graana", spider, mutate=no_size))
    assert res.rejected == 3
    assert scalar(db, "SELECT count(*) FROM graana.listings WHERE master_rejected_reason LIKE '%%size_sqft%%'") == 3


def test_master_row_points_back_to_portal_row(db, spider):
    write_batch(db, records("zameen", spider)[:1])
    with db.connection() as conn:
        src, schema = conn.execute("SELECT source_row_id, source_schema FROM master.listings").fetchone()
        assert conn.execute("SELECT count(*) FROM zameen.listings WHERE id = %s", (src,)).fetchone()[0] == 1
    assert schema == "zameen"
