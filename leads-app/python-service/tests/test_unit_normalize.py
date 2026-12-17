"""Unit tests: portal payload -> listing record (leads_scraper.normalize)."""

import json
from decimal import Decimal

import pytest

from leads_scraper import normalize as n
from tests.conftest import PORTALS, SCRAPED_AT, ctx_for, load_fixtures

pytestmark = pytest.mark.unit

CTX = {"scraped_at": SCRAPED_AT, "category": "house", "purpose": "sale", "city": "Islamabad", "url": None}
ALL_FIXTURES = [(portal, name, payload) for portal in PORTALS for name, payload in load_fixtures(portal)]


# --- helpers ------------------------------------------------------------------------

FIRST_SKIPS_EMPTY_VALUES_CASES = [
    ((None, "", "x"), "x"),
    (([], {}, 0), 0),
    ((None, None), None),
    (("a", "b"), "a"),
]


def test_first_skips_empty_values():
    for values, expected in FIRST_SKIPS_EMPTY_VALUES_CASES:
        assert n._first(*values) == expected


def test_content_hash_is_stable_and_hex():
    rec = {"price_pkr": 1, "size_sqft": Decimal("225"), "title": "t", "description": "d"}
    h = n.content_hash(rec)
    assert h == n.content_hash(dict(rec)) and len(h) == 64


CONTENT_HASH_CHANGES_WITH_EACH_TRACKED_FIELD_CASES = [("price_pkr", 2), ("size_sqft", Decimal("226")), ("title", "u"), ("description", "e")]


def test_content_hash_changes_with_each_tracked_field():
    for field, value in CONTENT_HASH_CHANGES_WITH_EACH_TRACKED_FIELD_CASES:
        rec = {"price_pkr": 1, "size_sqft": Decimal("225"), "title": "t", "description": "d"}
        assert n.content_hash(rec) != n.content_hash({**rec, field: value})


def test_content_hash_ignores_untracked_fields():
    rec = {"price_pkr": 1, "title": "t"}
    assert n.content_hash(rec) == n.content_hash({**rec, "bedrooms": 4})


LOCATION_ARRAYS_CASES = [
    (["Pakistan", "Punjab", "Rawalpindi", "Bahria Town", "Phase 7"], None,
     ("Rawalpindi", "Bahria Town", "Phase 7, Bahria Town, Rawalpindi")),
    (["Pakistan", "ICT", "Islamabad"], None, ("Islamabad", None, "Islamabad")),
    (["Pakistan"], "Lahore", ("Lahore", None, None)),
    ([], None, (None, None, None)),
]


def test_location_arrays():
    for names, fallback, expected in LOCATION_ARRAYS_CASES:
        assert n._location(names, fallback) == expected


# --- master_rejection ----------------------------------------------------------------

GOOD = {"price_pkr": 1, "size_sqft": Decimal("225"), "city": "Islamabad", "locality": "G-13",
        "category": "house", "url": "https://x"}


def test_master_rejection_accepts_complete_record():
    assert n.master_rejection(GOOD) is None


MASTER_REJECTION_NAMES_EACH_MISSING_FIELD_CASES = list(n.MASTER_REQUIRED)


def test_master_rejection_names_each_missing_field():
    for field in MASTER_REJECTION_NAMES_EACH_MISSING_FIELD_CASES:
        reason = n.master_rejection({**GOOD, field: None})
        assert reason.startswith("missing or invalid:") and field in reason


def test_master_rejection_zero_size():
    assert "size_sqft" in n.master_rejection({**GOOD, "size_sqft": Decimal("0")})


def test_master_rejection_unknown_category():
    assert "category" in n.master_rejection({**GOOD, "category": "castle"})


def test_master_rejection_lists_each_field_once():
    reason = n.master_rejection({**GOOD, "size_sqft": Decimal("-1"), "price_pkr": None})
    assert reason.count("size_sqft") == 1 and "price_pkr" in reason


def test_canonical_categories_match_shared_list():
    from leads_scraper.categories import CANONICAL_CATEGORIES
    assert n.CANONICAL == set(CANONICAL_CATEGORIES)


# --- ilaan URL builder -----------------------------------------------------------------

ILAAN_SLUG_CASES = [
    ("Bahria Town", "bahria-town"),
    ("  DHA Phase-2 ", "dha-phase-2"),
    ("G-13/4", "g-134"),
    ("Gulberg -- Greens", "gulberg-greens"),
]


def test_ilaan_slug():
    for text, slug in ILAAN_SLUG_CASES:
        assert n._ilaan_slug(text) == slug


JS_NUMBER_CASES = [(5, "5"), (5.0, "5"), ("10", "10"), (2.5, "2.5")]


def test_js_number():
    for value, out in JS_NUMBER_CASES:
        assert n._js_number(value) == out


def test_ilaan_url_full_shape():
    entry = {"propertyId": 775298, "landArea": 5, "areaUnitName": "Marla", "localityName": "Bahria Town",
             "cityName": "Rawalpindi"}
    url = n.ilaan_url(entry, "House", "forsale")
    assert url.startswith("https://www.ilaan.com/house-for-sale/5-marla-house-for-sale-in-bahria-town-rawalpindi-pid")


def test_ilaan_url_pid_is_reversible_sqid():
    url = n.ilaan_url({"propertyId": 42, "cityName": "Islamabad"}, "flat", "rent")
    code = url.rsplit("-pid", 1)[1]
    assert n._ILAAN_SQIDS.decode(code) == [42] and "/flats-for-rent/" in url


ILAAN_URL_INVALID_INPUTS_CASES = [
    ({"propertyId": None}, "house"),
    ({"propertyId": "abc"}, "house"),
    ({"propertyId": 0}, "house"),
    ({"propertyId": 5}, None),
]


def test_ilaan_url_invalid_inputs():
    for entry, ptype in ILAAN_URL_INVALID_INPUTS_CASES:
        assert n.ilaan_url(entry, ptype, "sale") is None


def test_ilaan_url_locality_from_address():
    url = n.ilaan_url({"propertyId": 9, "address": "PWD Housing, Islamabad"}, "plot", None)
    assert "/plots-for-sale/" in url and "-in-pwd-housing-" in url


def test_ilaan_url_unknown_type_uses_property_section():
    assert "/property-for-sale/" in n.ilaan_url({"propertyId": 9}, "castle", "sale")


def test_ilaan_search_from_spider_context():
    assert n._ilaan_search({"search": {"type": "house", "status": "forsale"}}) == ("house", "forsale")


def test_ilaan_search_from_source_url():
    payload = {"source_url": "https://api.ilaan.com/x?type=flat&status=forrent&page=1"}
    assert n._ilaan_search(payload) == ("flat", "forrent")


def test_ilaan_search_nothing_known():
    assert n._ilaan_search({}) == (None, None)


# --- minimal payloads per portal ----------------------------------------------------------

def zameen_payload(**detail):
    base = {"externalID": 123, "title": "  5 Marla   House ", "category": [{"slug": "Homes"}, {"slug": "Houses_Property"}],
            "purpose": "for-sale", "price": 18_500_000, "area": 104.5, "rooms": 3, "baths": 0,
            "location": [{"name": "Pakistan"}, {"name": "Punjab"}, {"name": "Rawalpindi"}, {"name": "Bahria Town"}],
            "phoneNumber": {"mobileNumbers": ["0300-1234567"]}, "createdAt": 1794200595,
            "link": "https://www.zameen.com/Property/x-123-1.html", "product": "hot"}
    base.update(detail)
    return {"detail": base}


def test_zameen_minimal_payload(settings):
    rec = n.normalize("zameen", zameen_payload(), CTX, settings)
    assert rec["external_id"] == "123" and rec["platform"] == "zameen"
    assert rec["category"] == "house" and rec["purpose"] == "sale"
    assert rec["price_pkr"] == 18_500_000 and rec["size_unit"] == "sqm"
    assert rec["city"] == "Rawalpindi" and rec["locality"] == "Bahria Town"
    assert rec["title"] == "5 Marla House" and rec["bedrooms"] == 3 and rec["bathrooms"] is None
    assert rec["_phone"] == "0300-1234567" and rec["is_featured"] is True


def test_zameen_hidden_price_and_rent(settings):
    rec = n.normalize("zameen", zameen_payload(hidePrice=True, purpose="for-rent"), CTX, settings)
    assert rec["price_pkr"] is None and rec["purpose"] == "rent" and "no price" in rec["_warnings"]


def test_zameen_unknown_category_falls_back_to_context(settings):
    rec = n.normalize("zameen", zameen_payload(category=[{"slug": "Mystery"}]), {**CTX, "category": "flat"}, settings)
    assert rec["category"] == "flat"


def test_zameen_free_product_not_featured(settings):
    assert n.normalize("zameen", zameen_payload(product="free"), CTX, settings)["is_featured"] is False


def test_zameen_missing_external_id_raises(settings):
    payload = zameen_payload()
    del payload["detail"]["externalID"]
    with pytest.raises(KeyError):
        n.normalize("zameen", payload, CTX, settings)


def olx_payload(leaf="houses", **ef):
    extra = {"price": 9_000_000, "ft": 5, "ft_unit": "Marla", "rooms": 2, "bathrooms": 2, "furnished": "yes"}
    extra.update(ef)
    return {"detail": {"externalID": 777, "slug": "nice-house", "title": "Nice", "category": [{"slug": "property-for-sale"}, {"slug": leaf}],
                       "extraFields": extra, "location": [{"name": "Pakistan"}, {"name": "ICT"}, {"name": "Islamabad"}, {"name": "G-13"}],
                       "createdAt": 1794200595},
            "contact_info": {"body": {"name": "Ali", "mobileNumbers": ["+923001234567"]}}}


def test_olx_minimal_payload(settings):
    rec = n.normalize("olx", olx_payload(), CTX, settings)
    assert rec["url"] == "https://www.olx.com.pk/item/nice-house-iid-777"
    assert rec["category"] == "house" and rec["size_sqft"] == Decimal("1125.00")
    assert rec["is_furnished"] is True and rec["seller_name"] == "Ali" and rec["image_urls"] == []


@pytest.mark.parametrize("leaf, otype, expected", [
    ("land-plots", "residential plot", "residential_plot"),
    ("land-plots", "commercial plot", "commercial_plot"),
    ("shops-offices-commercial-space", "shop", "shop"),
    ("shops-offices-commercial-space", "office", "office"),
    ("shops-offices-commercial-space", "other", "commercial_other"),
    ("apartments-flats", "", "flat"),
])
def test_olx_category_mapping(settings, leaf, otype, expected):
    assert n.normalize("olx", olx_payload(leaf, type=otype), CTX, settings)["category"] == expected


def test_olx_rent_from_top_category(settings):
    payload = olx_payload()
    payload["detail"]["category"][0]["slug"] = "property-for-rent"
    assert n.normalize("olx", payload, CTX, settings)["purpose"] == "rent"


def graana_payload(**d):
    base = {"id": 555, "customTitle": "Plot", "subtype": "residentialPlot", "purpose": "sale", "price": "1.2 Crore",
            "size": 10, "sizeUnit": "marla", "city.name": "Islamabad", "area.name": "B-17", "lat": 0, "lng": 0,
            "phone": "03001234567", "primaryFeatures": {"Corner": True, "Facing": "Park"},
            "propertyImages": [{"url": "a.jpg"}, {"url": "v.mp4", "type": "video"}], "createdAt": "2026-11-01T00:00:00Z"}
    base.update(d)
    return {"detail": base, "source_url": "https://www.graana.com/property/555"}


def test_graana_minimal_payload(settings):
    rec = n.normalize("graana", graana_payload(), CTX, settings)
    assert rec["price_pkr"] == 12_000_000 and rec["category"] == "residential_plot"
    assert rec["city"] == "Islamabad" and rec["locality"] == "B-17"
    assert rec["latitude"] is None and rec["longitude"] is None  # 0 means unknown
    assert rec["amenities"] == ["Corner", "Facing: Park"] and rec["image_urls"] == ["a.jpg"]
    assert rec["url"] == "https://www.graana.com/property/555" and rec["listed_at_precision"] == "exact"


def test_graana_agency_flag(settings):
    assert n.normalize("graana", graana_payload(agencyId=4), CTX, settings)["is_agency"] is True
    assert n.normalize("graana", graana_payload(), CTX, settings)["is_agency"] is False


def ilaan_payload(**e):
    base = {"propertyId": 775298, "heading": "House", "price": 25_000_000, "landArea": 1, "areaUnitName": "Kanal",
            "cityName": "Islamabad", "localityName": "DHA", "isDirectOwner": True, "verifiedDate": "2026-11-01T00:00:00Z",
            "coverImage": {"fullUrl": "https://img/1.jpg"}}
    base.update(e)
    return {"listing": base, "search": {"type": "house", "status": "forsale"},
            "reveal_contact": {"body": {"data": {"phone": "03001234567"}}}}


def test_ilaan_minimal_payload(settings):
    rec = n.normalize("ilaan", ilaan_payload(), CTX, settings)
    assert rec["size_sqft"] == Decimal("4500.00") and rec["is_agency"] is False
    assert rec["listed_at_precision"] == "estimated"  # verifiedDate is forced to estimated
    assert rec["url"].startswith("https://www.ilaan.com/house-for-sale/") and rec["_phone"] == "03001234567"


def test_ilaan_owner_unknown(settings):
    assert n.normalize("ilaan", ilaan_payload(isDirectOwner=None), CTX, settings)["is_agency"] is None


def test_normalize_accepts_iso_string_scraped_at(settings):
    rec = n.normalize("zameen", zameen_payload(), {**CTX, "scraped_at": SCRAPED_AT.isoformat()}, settings)
    assert rec["scraped_at"] == SCRAPED_AT


def test_normalize_unknown_platform_raises(settings):
    with pytest.raises(KeyError):
        n.normalize("craigslist", {}, CTX, settings)


def test_location_text_falls_back_to_locality_and_city(settings):
    rec = n.normalize("graana", graana_payload(), CTX, settings)
    assert rec["location_text"] == "B-17, Islamabad"


def test_untitled_listing_gets_placeholder(settings):
    assert n.normalize("graana", graana_payload(customTitle="   "), CTX, settings)["title"] == "(untitled)"


def test_unknown_size_unit_is_warned(settings):
    rec = n.normalize("graana", graana_payload(size=3, sizeUnit="acre"), CTX, settings)
    assert rec["size_sqft"] is None and any("unknown size unit" in w for w in rec["_warnings"])


# --- every captured fixture ------------------------------------------------------------------

FIXTURE_NORMALIZES_WITH_REQUIRED_SHAPE_CASES = ALL_FIXTURES


def test_fixture_normalizes_with_required_shape(settings):
    for case in FIXTURE_NORMALIZES_WITH_REQUIRED_SHAPE_CASES:
        portal, name, payload = case
        rec = n.normalize(portal, payload, ctx_for(portal, payload), settings)
        assert rec["platform"] == portal and rec["external_id"] == name
        assert len(rec["content_hash"]) == 64 and rec["title"]
        assert rec["purpose"] in ("sale", "rent") and rec["scraped_at"] == SCRAPED_AT


FIXTURE_RAW_HAS_NO_PLAINTEXT_PHONE_CASES = ALL_FIXTURES


def test_fixture_raw_has_no_plaintext_phone(settings):
    for case in FIXTURE_RAW_HAS_NO_PLAINTEXT_PHONE_CASES:
        portal, _, payload = case
        rec = n.normalize(portal, payload, ctx_for(portal, payload), settings)
        phone = rec["_phone"]
        if phone:
            digits = "".join(c for c in str(phone) if c.isdigit())[-7:]
            assert digits not in json.dumps(rec["raw"])


def test_ilaan_url_square_feet_label():
    url = n.ilaan_url({"propertyId": 7, "landArea": 850.0, "areaUnitName": "Sq Ft", "cityName": "Islamabad"}, "flat", "sale")
    assert "/flats-for-sale/850-sqft-flat-for-sale-in-islamabad-pid" in url
