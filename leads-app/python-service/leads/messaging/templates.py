"""Message templates (config.message_templates, edited under Outreach > Templates) and the values that fill them."""

from dataclasses import dataclass

from psycopg import Connection

from leads.messaging.channel import TemplateCall
from leads.messaging.rules import format_pkr, placeholders, render
from leads.settings import Settings

# The language a template was registered under in Meta's WhatsApp Manager.
LANG_CODE = {"EN": "en", "ROMAN_UR": "ur"}
PREFERRED_LANGUAGE = "ROMAN_UR"  # most buyers in Islamabad and Rawalpindi write Roman Urdu


@dataclass(frozen=True)
class Template:
    id: str
    key: str
    body: str
    language: str
    wa_name: str | None
    meta_status: str


def choose(rows: list[Template], cloud: bool, prefer: str = PREFERRED_LANGUAGE) -> Template | None:
    """The template to use: for the Cloud API only Meta-approved ones with a template name; Roman Urdu first."""
    usable = [t for t in rows if not cloud or (t.wa_name and t.meta_status == "APPROVED")]
    usable.sort(key=lambda t: (t.language != prefer, t.key))
    return usable[0] if usable else None


def load(conn: Connection, purpose: str) -> list[Template]:
    rows = conn.execute(
        """SELECT id::text, key, body, language::text, wa_template_name, meta_status
           FROM config.message_templates
           WHERE purpose = %s::config."TemplatePurpose" AND active AND archived_at IS NULL""",
        (purpose,)).fetchall()
    return [Template(*r) for r in rows]


def pick(conn: Connection, purpose: str, cloud: bool) -> Template | None:
    return choose(load(conn, purpose), cloud)


def by_id(conn: Connection, template_id: str) -> Template | None:
    r = conn.execute(
        """SELECT id::text, key, body, language::text, wa_template_name, meta_status
           FROM config.message_templates WHERE id = %s""", (template_id,)).fetchone()
    return Template(*r) if r else None


def call_for(t: Template, values: dict[str, str | None]) -> TemplateCall:
    """The Cloud API call for an approved template, its placeholders filled in body order."""
    return TemplateCall(t.wa_name or t.key, LANG_CODE.get(t.language, "en"),
                        [(n, values.get(n) or "") for n in placeholders(t.body)])


def fill(t: Template, values: dict[str, str | None]) -> str:
    return render(t.body, values)


# --- the facts a message may mention --------------------------------------------------------

@dataclass(frozen=True)
class ListingFacts:
    """A LEADS listing as buyers see it. Never the owner's name or number."""
    id: str
    title: str
    category: str
    sub_type: str | None
    price_pkr: int | None
    size: str
    bedrooms: int | None
    bathrooms: int | None
    area: str
    city: str
    description: str
    slug: str
    live: bool  # approved, not blocked or deleted

    def for_ai(self, link: str | None) -> dict:
        return {
            "title": self.title, "type": (self.sub_type or self.category).replace("-", " ").lower(),
            "price": format_pkr(self.price_pkr), "size": self.size, "bedrooms": self.bedrooms,
            "bathrooms": self.bathrooms, "area": self.area, "city": self.city,
            "description": self.description[:800], "link": link,
        }


UNIT = {"MARLA": "Marla", "KANAL": "Kanal", "SQFT": "sq ft", "SQYD": "sq yd"}


def listing_facts(conn: Connection, listing_id: str) -> ListingFacts | None:
    r = conn.execute(
        """SELECT l.id::text, l.title, l.category, l.sub_type, l.price_pkr, l.size_value, l.size_unit,
                  l.bedrooms, l.bathrooms, coalesce(loc.name, ''), coalesce(rg.name, ''),
                  coalesce(l.description, ''), l.slug,
                  l.status = 'APPROVED' AND l.blocked_at IS NULL AND l.archived_at IS NULL
           FROM app.listings l
           JOIN config.regions rg ON rg.id = l.region_id
           LEFT JOIN config.localities loc ON loc.id = l.locality_id
           WHERE l.id = %s""", (listing_id,)).fetchone()
    if not r:
        return None
    size = f"{float(r[5]):g} {UNIT.get(r[6], r[6].lower())}" if r[5] is not None else ""
    return ListingFacts(r[0], r[1], r[2], r[3], r[4], size, r[7], r[8], r[9], r[10], r[11], r[12], r[13])


def listing_link(s: Settings, slug: str) -> str | None:
    return s.link_for_people(s.buyer_site_url, f"/property/{slug}")


def buyer_values(f: ListingFacts, buyer_name: str | None, s: Settings) -> dict[str, str | None]:
    """Values for {{placeholders}} in buyer messages."""
    return {
        "buyer_name": buyer_name, "listing_title": f.title, "price": format_pkr(f.price_pkr),
        "area": f.area, "city": f.city, "size": f.size, "link": listing_link(s, f.slug),
    }
