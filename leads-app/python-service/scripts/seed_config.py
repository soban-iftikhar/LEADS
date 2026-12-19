#!/usr/bin/env python3
"""Seed the config schema: regions, localities, portals, city mappings, package plans, message templates (idempotent).

City ids below were read off each portal's own city URLs on 10 Nov 2026:
  zameen  /Homes/Islamabad-3-1.html            Rawalpindi-41
  olx     /islamabad_g4060615/houses_c1721     /rawalpindi_g4060681/...
  graana  /sale/house-sale-islamabad-1/        /sale/house-sale-rawalpindi-3/
  ilaan   properties-new/v2?cityId=3           cityId=10
To add a city later, insert rows here or from the admin dashboard; no spider changes.
Rows that already exist are left alone, so values changed from the admin dashboard survive a re-run.

Usage: python scripts/seed_config.py
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from leads.db import close_pool, get_pool  # noqa: E402

REGIONS = [("Islamabad", "islamabad", True), ("Rawalpindi", "rawalpindi", True)]
PORTALS = [  # slug, name, requests per minute
    ("zameen", "Zameen", 15),
    ("olx", "OLX", 15),
    ("graana", "Graana", 6),
    ("ilaan", "Ilaan", 15),
]
# region slug -> (name, slug, parent slug or None). Parents are listed before their children.
LOCALITIES = {
    "islamabad": [
        ("G-13", "g-13", None), ("G-13/1", "g-13-1", "g-13"), ("G-13/2", "g-13-2", "g-13"),
        ("G-13/3", "g-13-3", "g-13"), ("G-13/4", "g-13-4", "g-13"),
        ("G-14", "g-14", None), ("G-14/4", "g-14-4", "g-14"),
        ("G-11", "g-11", None), ("F-11", "f-11", None), ("F-11/1", "f-11-1", "f-11"),
        ("E-11", "e-11", None), ("I-8", "i-8", None), ("B-17", "b-17", None),
        ("DHA", "dha", None), ("DHA Phase 2", "dha-phase-2", "dha"),
        # the sectors and societies buyers search most (portal area guides, Dec 2026)
        ("DHA Phase 1", "dha-phase-1", "dha"), ("DHA Phase 5", "dha-phase-5", "dha"), ("DHA Valley", "dha-valley", "dha"),
        ("E-7", "e-7", None), ("F-6", "f-6", None), ("F-7", "f-7", None), ("F-8", "f-8", None),
        ("F-10", "f-10", None), ("G-6", "g-6", None), ("G-7", "g-7", None), ("G-8", "g-8", None),
        ("G-9", "g-9", None), ("G-15", "g-15", None), ("G-16", "g-16", None), ("H-13", "h-13", None),
        ("I-10", "i-10", None), ("I-14", "i-14", None), ("D-12", "d-12", None),
        ("Multi Gardens", "multi-gardens", "b-17"),
        ("Gulberg", "gulberg", None), ("Gulberg Greens", "gulberg-greens", "gulberg"),
        ("Gulberg Residencia", "gulberg-residencia", "gulberg"),
        ("Bahria Enclave", "bahria-enclave", None), ("Bani Gala", "bani-gala", None),
        ("Chak Shahzad", "chak-shahzad", None), ("Soan Garden", "soan-garden", None),
        ("PWD Housing Scheme", "pwd-housing-scheme", None), ("Naval Anchorage", "naval-anchorage", None),
        ("Top City 1", "top-city-1", None), ("Faisal Town", "faisal-town", None),
        ("Margalla Town", "margalla-town", None), ("Tarlai", "tarlai", None),
        ("Jinnah Garden", "jinnah-garden", None), ("Taj Residencia", "taj-residencia", None),
        ("Park View City", "park-view-city", None),
    ],
    "rawalpindi": [
        ("Bahria Town", "bahria-town", None), ("Bahria Town Phase 7", "bahria-town-phase-7", "bahria-town"),
        ("Bahria Town Phase 8", "bahria-town-phase-8", "bahria-town"),
        ("Gulraiz", "gulraiz", None), ("Satellite Town", "satellite-town", None),
        ("Adiala Road", "adiala-road", None), ("Saddar", "saddar", None),
        ("Chaklala Scheme 3", "chaklala-scheme-3", None),
        ("Bahria Town Phase 4", "bahria-town-phase-4", "bahria-town"),
        ("Westridge", "westridge", None), ("Askari 14", "askari-14", None), ("Media Town", "media-town", None),
        ("Airport Housing Society", "airport-housing-society", None), ("Lalazar", "lalazar", None),
        ("Gulistan Colony", "gulistan-colony", None), ("Muslim Town", "muslim-town", None),
        ("Shamsabad", "shamsabad", None), ("Defence Road", "defence-road", None),
        ("Capital Smart City", "capital-smart-city", None), ("Blue World City", "blue-world-city", None),
        ("Gulshan Abad", "gulshan-abad", None), ("Dhamial", "dhamial", None), ("Morgah", "morgah", None),
    ],
}
# name, lead count, price (PKR), delivery days, sort order. Starting values (OQ-15); the admin edits them.
PLANS = [("Starter", 25, 12_500, 60, 1), ("Growth", 100, 40_000, 60, 2), ("Pro", 250, 87_500, 60, 3)]
# key, purpose, language, body. First wordings; staff edit them in Outreach > Templates. They have no Cloud
# API name and are not approved by Meta, so a person sends them from the send queue until they are.
# The seller invite must say what a yes means: we list that property (DR-59, OQ-17).
TEMPLATES = [
    ("buyer_first_touch_ur", "BUYER_CAMPAIGN", "ROMAN_UR",
     "Assalam o Alaikum {{buyer_name}}! LEADS se baat kar rahe hain. {{area}}, {{city}} mein {{listing_title}} sale par hai, "
     "demand {{price}}.\n{{link}}\nKya aap dekhna chahenge? Aainda message na chahiye ho to STOP likh dein."),
    ("buyer_first_touch_en", "BUYER_CAMPAIGN", "EN",
     "Hello {{buyer_name}}! This is LEADS. {{listing_title}} is for sale in {{area}}, {{city}}, asking {{price}}.\n{{link}}\n"
     "Would you like to see it? Reply STOP if you don't want messages from us."),
    ("seller_invite_ur", "PROSPECT_SELLER", "ROMAN_UR",
     "Assalam o Alaikum {{seller_name}}! Hum LEADS se hain. Humne aap ka ishtihar dekha: {{listing_title}}, {{area}}. "
     "Hum is ke liye buyers dhoond sakte hain. Agar aap HAAN likhein to hum aap ke ishtihar ki tafseel aur tasveerein "
     "LEADS par laga denge. Aainda message na chahiye ho to STOP likh dein."),
    ("seller_invite_en", "PROSPECT_SELLER", "EN",
     "Hello {{seller_name}}! This is LEADS. We saw your ad: {{listing_title}}, {{area}}. We can find buyers for it. If you "
     "reply YES, we will put this property on LEADS with the details and photos of your ad. Reply STOP if you don't want "
     "messages from us."),
    ("follow_up_ur", "FOLLOW_UP", "ROMAN_UR",
     "Assalam o Alaikum {{buyer_name}}! Humne pehle {{listing_title}}, {{area}} ke bare mein baat ki thi. Yeh abhi bhi "
     "available hai, demand {{price}}.\n{{link}}\nKya ab aap dekhna chahenge? Message na chahiye ho to STOP likh dein."),
    ("follow_up_en", "FOLLOW_UP", "EN",
     "Hello {{buyer_name}}! We talked earlier about {{listing_title}} in {{area}}. It is still available, asking {{price}}.\n"
     "{{link}}\nWould you like to see it now? Reply STOP if you don't want messages from us."),
]
MAPS = {  # portal -> region slug -> external city id
    "zameen": {"islamabad": "3", "rawalpindi": "41"},
    "olx": {"islamabad": "islamabad_g4060615", "rawalpindi": "rawalpindi_g4060681"},
    "graana": {"islamabad": "islamabad-1", "rawalpindi": "rawalpindi-3"},
    "ilaan": {"islamabad": "3", "rawalpindi": "10"},
}


def main():
    with get_pool().connection() as conn, conn.transaction():
        for name, slug, active in REGIONS:
            conn.execute(
                "INSERT INTO config.regions (name, slug, active) VALUES (%s, %s, %s) "
                "ON CONFLICT (slug) DO NOTHING", (name, slug, active))
        for slug, name, rpm in PORTALS:
            conn.execute(
                "INSERT INTO config.portals (slug, name, requests_per_minute) VALUES (%s, %s, %s) "
                "ON CONFLICT (slug) DO NOTHING", (slug, name, rpm))
        for portal, cities in MAPS.items():
            for region, ext in cities.items():
                conn.execute(
                    """INSERT INTO config.portal_region_maps (portal_id, region_id, external_city_id)
                       SELECT p.id, r.id, %s FROM config.portals p, config.regions r
                       WHERE p.slug = %s AND r.slug = %s
                       ON CONFLICT (portal_id, region_id) DO NOTHING""", (ext, portal, region))
        for region, rows in LOCALITIES.items():
            for name, slug, parent in rows:
                conn.execute(
                    """INSERT INTO config.localities (region_id, name, slug, aliases, parent_id)
                       SELECT r.id, %s, %s, '{}',
                              (SELECT l.id FROM config.localities l WHERE l.region_id = r.id AND l.slug = %s)
                       FROM config.regions r WHERE r.slug = %s
                       ON CONFLICT (region_id, slug) DO NOTHING""", (name, slug, parent, region))
        for name, leads, price, days, order in PLANS:
            conn.execute(
                """INSERT INTO config.package_plans (name, lead_count, price_pkr, delivery_days, sort_order)
                   SELECT %s, %s, %s, %s, %s
                   WHERE NOT EXISTS (SELECT 1 FROM config.package_plans WHERE name = %s)""",
                (name, leads, price, days, order, name))
        for key, purpose, language, body in TEMPLATES:
            conn.execute(
                """INSERT INTO config.message_templates (key, purpose, language, body)
                   VALUES (%s, %s::config."TemplatePurpose", %s::config."TemplateLanguage", %s) ON CONFLICT (key) DO NOTHING""",
                (key, purpose, language, body))
        counts = conn.execute(
            """SELECT (SELECT count(*) FROM config.portal_region_maps),
                      (SELECT count(*) FROM config.localities),
                      (SELECT count(*) FROM config.package_plans),
                      (SELECT count(*) FROM config.message_templates)""").fetchone()
    print(f"config seeded: {counts[0]} portal/city mappings, {counts[1]} localities, {counts[2]} package plans, {counts[3]} message templates")
    close_pool()


if __name__ == "__main__":
    main()
