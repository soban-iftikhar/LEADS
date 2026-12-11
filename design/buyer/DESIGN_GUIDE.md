# LEADS Buyer Site — Design & Build Guide

Read this whole file before writing any buyer-site code.

## 0. What you are building, and from which source

The buyer site is the public catalog. Buyers browse checked listings in Islamabad and Rawalpindi for free and contact the seller after verifying their phone. It does **not** sell leads and shows **no** partner pricing. That lives on the seller landing (`sell.leads.pk`).

| Part | Source of truth | How to use it |
|---|---|---|
| Home / landing, header, footer, About, Contact, Saved | **LEADS design canvas** (file `Main.dc.html`) | Copy the layout, spacing and copy exactly. Sections 4–6 and 8 of this guide spell them out. |
| Property detail page, search results, filters, map search, similar homes, gallery | **TurkRealtors customer site**: https://turkrealtors-customer.vercel.app/en (example detail page: https://turkrealtors-customer.vercel.app/en/listings/demo-plaza-for-sale-in-mahmutlar-35) | Copy the **structure and behaviour** exactly: order of blocks, tabs, sidebar, interactions, breakpoints. Restyle it with the LEADS tokens in §2, and swap the Turkish fields for the Pakistani ones in §7. |

When you copy from TurkRealtors, **never** carry over:
- red, the red logo, or the `Become a partner` button
- EN/TR language switch, EUR currency select
- Turkish fields (tapu, m², Alanya…)
- `Projects`, `Hotels`, `Services`, `Blogs` nav items

If a screen exists in neither source, ask before inventing it. That rule is already in `design/README.md`.

## 1. Hard rules

1. **Colours:** white, black and one yellow accent, plus greys. No red, no pink, no gradients, no glossy effects, no solid offset ("brutalist") shadows.
2. **Light theme first.** Dark mode is optional later and must be easy on the eyes.
3. **Font:** Poppins via `next/font/google`, weights 400/500/600/700, `display: swap`. This applies to the buyer site only; the seller side keeps its own font.
4. **Corners are rounded** on the buyer site (see the radii in §2). The square "Signboard" radii in `src/styles/tokens.css` stay for the seller/agency app and must not leak into the buyer site.
5. **No mock data in app code.** Every listing, area, seller and price comes from the DB. Dev data lives only in `prisma/seed/*` fixtures.
6. **Code:**
   - Next.js App Router conventions, Server Components by default, and `"use client"` only where interaction needs it.
   - Strict TypeScript and zod at every boundary.
   - Reuse `src/components/ui/*` where one fits; add a buyer variant instead of duplicating it.
   - High cohesion and low coupling: one feature folder, `src/features/buyer/*`.
7. **Git:**
   - Conventional commits (`feat:`, `fix:`, `refactor:`, `chore:`), kept short.
   - Work on a feature branch (e.g. `buyer-site`) and never push to `main`. Merge to main only through a PR, without squashing.
8. **Contact gate:** Show number, WhatsApp, Email and Book a visit all require a **verified phone**. A buyer with no session gets the phone gate modal (§5.12). Seller numbers never reach the client until the server has checked the session.

## 2. Tokens (buyer theme)

Scope everything to the buyer layout with `<body data-site="buyer">` (or a wrapper div), so the seller app's tokens are untouched. Reuse the brand yellow already in `tokens.css` (`--m: #F2C230`).

```css
/* src/styles/buyer.css — imported only by app/(buyer)/layout.tsx */
[data-site="buyer"] {
  /* surfaces */
  --b-bg: #FFFFFF;         /* page */
  --b-g1: #F5F5F2;         /* soft fill: hero panel, step cards, hover */
  --b-g2: #ECECE8;         /* quiet fill: segmented track, tag.g */
  --b-line: #E3E3DE;       /* card borders, dividers */
  --b-line2: #CDCDC7;      /* input borders, outline buttons */

  /* text */
  --b-ink: #141413;        /* primary text, black buttons */
  --b-ink2: #45453F;       /* body copy */
  --b-ink3: #66665F;       /* muted, labels, meta */

  /* accent: one variable drives every yellow */
  --b-y: var(--m, #F2C230);
  --b-yh: color-mix(in srgb, var(--b-y) 86%, #000);   /* hover */
  --b-ys: color-mix(in srgb, var(--b-y) 24%, #fff);   /* soft tint: tags, icon tiles */
  --b-ym: color-mix(in srgb, var(--b-y) 55%, #fff);   /* mid tint */

  /* radii */
  --b-r-sm: 10px;   /* nav links, menu items, small pills */
  --b-r-md: 12px;   /* buttons, inputs, chips-in-forms, contact buttons */
  --b-r-lg: 18px;   /* listing cards, list rows, contact cards */
  --b-r-xl: 22px;   /* sidebar card, gallery, trust strip, tables */
  --b-r-2xl: 28px;  /* hero panel, dark CTA band */
  --b-r-pill: 999px;/* filter chips, tags, eyebrow */

  /* elevation (soft only) */
  --b-sh-card: 0 18px 40px -20px rgba(20, 20, 19, .28);   /* card hover, sidebar, menus */
  --b-sh-pop: 0 12px 28px -16px rgba(20, 20, 19, .35);    /* floating badges */

  font-family: var(--font-poppins), system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 15px;
  line-height: 1.6;
  color: var(--b-ink);
  background: var(--b-bg);
  -webkit-font-smoothing: antialiased;
}
[data-site="buyer"] :focus-visible { outline: 2px solid var(--b-ink); outline-offset: 2px; }
```

**Using yellow:**
- Yellow is a **fill**: primary buttons, active-tab underline, highlight behind a word, map pin, open-FAQ icon, icon tiles (`--b-ys`).
- Text on yellow is always `--b-ink`.
- Never use yellow text on white.
- Aim for about 90% neutral and 10% yellow on any screen.

**Type scale (Poppins):**

| Role | Size / weight / tracking | Where |
|---|---|---|
| Display h1 | `clamp(36px, 3.6vw, 54px)` / 700 / -0.03em, line-height 1.12, `text-wrap: balance` | home hero |
| Page h1 | `clamp(28px, 2.6vw, 38px)` / 700 / -0.025em | property title |
| Page h1 (About/Contact) | `clamp(34px, 3.4vw, 50px)` / 700 / -0.03em | |
| Section h2 | 32px / 700 / -0.025em (26px under 860px) | "Residential properties", "Similar homes" |
| Card price | 20px / 700 / -0.02em, then `<small>` 12.5px/600 `--b-ink3` for "49.0 Lac / marla" | |
| Big price | 32–34px / 700 | sidebar, Overview tab |
| Card title | 15.5px / 600 | |
| Body | 15px / 400; lead paragraph 17px, line-height 1.7–1.75 | |
| Meta / location | 13.5px `--b-ink3` | |
| Label (uppercase) | 13px / 600 / 0.06em uppercase `--b-ink3` | GENERAL, BUILDING, LEGAL |
| Field label | 12.5px / 700 `--b-ink2` | |

**Layout:**
- **Container:** `max-width: 1320px`, padding `0 40px` (28px under 1180px, 16px under 860px).
- **Breakpoints:** 1400 / 1180 / 860.
- **Sections:** `padding-top: 80px` (56px mobile), 24px gap between heading and content.
- **Card grid:** `repeat(auto-fill, minmax(min(260px, 100%), 1fr))`, gap 24px.
- **Icons:** 24px viewBox stroke icons, stroke-width 2–2.6, `currentColor`. Use the existing `src/components/ui/Icon.tsx` set and add icons there.

## 3. Routes (buyer site = `leads.pk`)

The buyer site has its own domain. The seller promo lives on `sell.leads.pk` and the panel on `app.leads.pk` (see `PORTALS_AND_ACCESS.md`). So buyer routes sit at the root:

| Route | Page | Notes |
|---|---|---|
| `/` | Buyer home (§4) | |
| `/[city]` | Search results, list + map toggle (§6) | `city` ∈ `islamabad`, `rawalpindi`. Filters in the query string (§6.2). |
| `/[city]/[category]` | Same page, SEO entry | `category` ∈ `residential`, `commercial`, `land`, or a sub-type slug (`houses`, `plots`…). |
| `/property/[slug]` | Property detail (§7) | Linked from WhatsApp messages. |
| `/saved` | Saved homes + visits | Buyer session required. |
| `/about` | About + FAQs | `#faq` anchor. |
| `/contact` | Contact + complaint | `?tab=complaint` opens the complaint tab. |
| `/login`, `/signup` | Buyer phone OTP sign-in | Buyer accounts only. Sellers and agents sign in on `app.leads.pk`. |

Route group: `app/(buyer)/` with its own `layout.tsx` (top bar, header, footer, `data-site="buyer"`). The links "List your property" and "Sell with LEADS" go to `https://sell.leads.pk`.

## 4. Home page (keep the LEADS design — do NOT copy TurkRealtors here)

Order is fixed. Measurements are at 1440px wide.

1. **Top bar** (40px, `--b-ink` bg, 13px text in `#D9D9D3`):
   - Left: yellow check icon and "Free for buyers. Every listing is visited and its papers checked."
   - Right: city toggle (Islamabad | Rawalpindi; active one is a white pill) and the link "List your property →" pointing to the seller site.
2. **Header** (72px, sticky, `rgba(255,255,255,.96)` with an 8px backdrop blur, bottom border `--b-line`). Grid is `auto 1fr auto`.
   - **Left:** logo (34px yellow rounded square with the house mark) and the word "leads" (21px/700).
   - **Centre:**
     - Residential ▾, Commercial ▾, Land ▾: hover/focus dropdowns listing each sub-type with its count.
     - Map search, About us, Contact.
     - Nav links are 40px tall, 14.5px/500, radius 10, `--b-g1` hover; the current page gets `aria-current` and the g1 background.
   - **Right:**
     - "Sell with LEADS" outline small button (hidden under 1180px)
     - Saved (heart icon + count)
     - Sign in (black small button)
3. **Hero.** Two columns `1fr / 1.08fr`, gap 56, padding 44/40. **It must fit above the fold at 1440×900** (top bar + header + hero ≈ 730px).
   - **Left column, top to bottom:**
     - Eyebrow pill: yellow dot and "{N} checked listings in {City}".
     - H1: "Buy property in {City}, **checked** before you visit." The word "checked" sits on a yellow highlight with radius 12.
     - Lead paragraph, 17px, max-width 520.
     - CTAs: yellow large "Browse properties →" and outline large "Explore the map".
     - KPI row with dividers: checked listings / areas covered / "PKR 0 fee for buyers". All numbers come from the DB.
   - **Right column:** rounded-28 `--b-g1` panel holding the isometric street scene (SVG; source in the canvas).
     - Houses that carry a live listing are yellow.
     - Price pins ("6.2 Cr D-12") open the listing.
     - A floating white badge at bottom-left reads "Yellow homes are on sale / Tap a price to open it".
     - Animations (sun, kite, cars, pin float) stop under `prefers-reduced-motion`.
4. **Trust strip.** One bordered rounded-22 box with 4 columns: Visited in person · Papers seen · Price compared · Free for buyers. Each column has a 40px `--b-ys` icon tile, a 15/600 title and a 13px line.
5. **Listing sections by category, right after the hero.** In order: "Residential properties", "Plots & land", then "Commercial properties".
   - Each has an h2 + subline, a "See all N" link, a sub-type chip row (All N, Houses N, Apartments N…), and 4 cards.
   - **No** "Browse by category" block and **no** "Hot areas" block. Both were removed on purpose.
6. **How it works**, 3 steps, with a CTA.
7. **Popular searches.** A link grid built from the top 9 (type × area) pairs in the DB, e.g. "Houses for sale in G-13 · 4". These are real internal links to the search page; they matter for SEO.
8. **Seller band.** Black rounded-28 band: "Selling a house or plot?" and a yellow "List with LEADS" button linking to the seller site.
9. **Footer:**
   - Logo and blurb
   - Columns for Buy (categories), Areas, and Company (About us, FAQs → `/about#faq`, Contact us, File a complaint → `/contact?tab=complaint`)
   - Bottom line

The home page has **no FAQ**. FAQs live on `/about`.

## 5. Components

| # | Component | Spec |
|---|---|---|
| 5.1 | **Button** | 44px, padding 0 20, radius 12, 14.5/600, 1.5px border. Variants: `outline` (white, black border, g1 hover), `primary` (yellow, hover `--b-yh`), `dark` (black/white, hover #2B2B28), `ghost` (no border). Sizes: `sm` 38px, `lg` 52px, plus `wide` (100%). Press scale .97. |
| 5.2 | **Chip** (filters) | 36px pill, 1.5px `--b-line2` border, 13.5/500, optional count in `--b-ink3`. Hover border black; selected = black fill, white text. |
| 5.3 | **Tag** | 24px pill, 12/600. Variants: `dark` (type tag on photos), `yellow`, `soft` (`--b-ys`), `grey`. On the detail page tags use radius 8 (TurkRealtors style). |
| 5.4 | **Field / Input / Select / Textarea** | Label 12.5/700 above, then a 48px input with a 1.5px `--b-line2` border, radius 12, 14.5px. Textarea has min-height 132. Errors use a soft-yellow box (`--b-ys`) with black 13/600 text and `role="alert"` (never red). |
| 5.5 | **Listing card** | Radius 18, 1px `--b-line`; on hover the border clears, `--b-sh-card` appears and it lifts by 4px. Photo is 4:3 with a type tag and "Checked" tag top-left and a save heart (40px white circle) top-right. Body padding 16/18/18 holds: price (+ "/ marla"), title, location, specs row (size · beds · baths · Corner), then actions: outline "Show number" plus a 44px yellow WhatsApp icon button. |
| 5.6 | **Section heading** | h2 + subline on the left, "See all N" text link (yellow 2px underline) on the right, aligned to the bottom. |
| 5.7 | **Segmented control** | g1 track with 4px padding and radius 14; items are 40px, 14/600; the selected item is white with a 1px shadow. Used for About FAQ topics and Contact tabs. |
| 5.8 | **FAQ accordion** | Native `<details>`, row border-bottom, 16/600 question, 30px round "+" icon that turns 45° and fills yellow when open. The FAQ JSON-LD must use the same array the page renders. |
| 5.9 | **KPI** | Value 28/700, label 13 `--b-ink3`, 1px divider between items. |
| 5.10 | **Toast** | Black pill, bottom centre, auto-hides after 2.6s (the app already has `sonner`; style it this way). |
| 5.11 | **Nav dropdown** | 230px min, radius 16, `--b-sh-card`, 8px padding, 40px rows with the count on the right. Opens on hover and focus-within. |
| 5.12 | **Phone gate modal** | Title "Verify your phone to contact sellers", +92 prefix input, "Send code" → 6 OTP boxes → done. It then continues the action the buyer clicked (number / WhatsApp / email / visit). Uses the existing `PHONE_OTP` flow. |
| 5.13 | **Book a visit modal** | Next 7 days as day chips, time slots (10:00–18:00), optional note, then "Request visit". Confirmation goes by WhatsApp. |

## 6. Search results, filters, map search (structure from TurkRealtors)

Copy the TurkRealtors search/list page structure: results grid, sort, list ↔ map toggle, and pins that sync with cards. **Soban will send a separate design for the filter panel. Build the panel from that design when it arrives**, and keep the filter state contract below stable.

### 6.1 Results page
- Header row: "{N} properties for sale in {City}", a sort select (Newest, Price low→high, Price high→low, Price per marla low→high, Biggest first), and List | Map toggle.
- List: the card grid (§5.5) with 12 per page and numbered pagination.
- Map:
  - Split view, list on the left and the map on the right, as TurkRealtors does it.
  - Price pins ("1.6 Cr") on the map. Hovering a card highlights its pin; clicking a pin highlights the card and scrolls to it.
  - Map is Leaflet (`react-leaflet`) with OpenStreetMap tiles, the same stack TurkRealtors uses, with pins styled in LEADS colours.
- Empty state: "No checked listings match. Try removing a filter." plus a reset button.

### 6.2 Filter fields (Pakistan) and URL contract

| Param | Field | Values |
|---|---|---|
| `type` | Category | `residential` \| `commercial` \| `land` |
| `kind` | Sub-type | Residential: house, villa, apartment, upper-portion, lower-portion, penthouse, farm-house. Commercial: shop, office, warehouse, building. Land: residential-plot, commercial-plot, agricultural-land, plot-file |
| `area` | Locality (multi) | `Locality.slug`, e.g. `g-13,dha-phase-2` (search-as-you-type over name + aliases) |
| `min`, `max` | Price PKR | presets: 50 Lac, 1 Cr, 2 Cr, 3 Cr, 5 Cr, 10 Cr+ |
| `size_min`, `size_max`, `unit` | Size | `unit` ∈ `marla` \| `kanal` \| `sqft`; presets 3, 5, 7, 10 Marla, 1 Kanal, 2 Kanal |
| `beds` | Bedrooms | 1, 2, 3, 4, 5+ |
| `baths` | Bathrooms | 1, 2, 3, 4+ |
| `papers` | Papers | `registry`, `transfer`, `allotment`, `file` |
| `approved` | Approved by | `cda`, `rda`, `noc` |
| `possession` | Possession ready | `1` |
| `inst` | Installments | `1` |
| `flags` | Corner, Park facing, Main boulevard | `corner,park-facing,boulevard` |
| `furnished` | Furnishing | `furnished`, `semi`, `unfurnished` |
| `sort` | Sort | `new` \| `price-asc` \| `price-desc` \| `ppm-asc` \| `size-desc` |
| `page` | Page | 1-based |

- Filters live in the URL, so they survive refresh and back.
- The server validates them with zod and ignores unknown values.

## 7. Property detail page `/property/[slug]` (exact TurkRealtors structure)

Reference: the TurkRealtors detail page linked in §0. Container 1320; main column `1fr`, sidebar 380px, gap 32.

### 7.1 Head (full width)
1. **Breadcrumb**, 14.5px `--b-ink3`, last item `--b-ink` 500: `Home / {Category} / {H1}`. The category links to the search page filtered by it.
2. **Tags**, radius 8: dark "For sale" · soft "{Sub-type}" · soft "Checked by LEADS".
3. **H1:** "{Title} for sale in {Locality}", e.g. "1 Kanal house for sale in DHA Phase 2 Sector A".
4. **Address line:** pin icon and "{Street}, {Locality}, {City}", 16px `--b-ink3`.
5. **Tab bar:** Photos · Overview · Details · Features · Price · Location.
   - Buttons are 50px, 15/500 (selected 600); the selected tab gets a 3px yellow underline.
   - The bar's bottom border spans only the main column width; on the Location tab it spans the full width.
   - Tabs are hash links (`#photos`, `#overview`…) so they can be shared, and the content swaps without a page load.

### 7.2 Sidebar card (every tab except Location)
- Sticky (`top: 92px`), radius 22, 1px border, `--b-sh-card`, padding 22.
- **Price:** 32/700, e.g. "PKR 9.8 Crore", with a divider below.
- **3 rows** (label `--b-ink3` left, value 600 right, divider between): Area ("1 Kanal") · Papers ("Registry + intiqal") · Listing no. ("LDS-10212").
- **Seller row:** 48px black rounded-12 avatar with white initials, then "Your agent" (agent account) or "Owner" in 12.5px and the name in 16/600.
- **Primary button:** yellow, 52px, wide, calendar icon, "Schedule a Visit". It changes to "Visit requested" once requested.
- **3 equal grey buttons** (58px, radius 12, `--b-g1`, icon above a 12.5/600 label): Show number · Email · WhatsApp. "Show number" turns into the number once revealed.

### 7.3 Tabs

| Tab | Content |
|---|---|
| **Photos** | <ul><li>Main image: 500px tall, radius 22.</li><li>Dark pill top-right: "⤢ Enlarge photo", opens a full-screen lightbox.</li><li>White round 42px prev/next arrows centred on each side.</li><li>Dark pill bottom-left: "{Room} · Photo 1 of N".</li><li>Thumbnail row below (112×72, radius 10; the active one has a 2px black border).</li><li>Keyboard ← → in the lightbox. Images via `next/image` from Cloudinary.</li></ul> |
| **Overview** | Price 34/700 · chips row (1px border, radius 10, 36px): sub-type, size, beds, building age or "Possession ready" · "Description" h2 22/600 · description paragraph 16.5px `--b-ink2`. |
| **Details** | <ul><li>Groups with an uppercase label (GENERAL / BUILDING or PLOT / LEGAL).</li><li>Each group is a bordered radius-16 table with **2 columns of key → value pairs**, rows 13px/16px padded with a divider between.</li><li>Left-column cells have a `#FAFAF8` fill and a right border.</li><li>The label is `--b-ink3` on the left and the value 600 is right-aligned.</li><li>Rows with no value are hidden. Fields are in §7.4.</li></ul> |
| **Features** | Uppercase group labels (HOME or PLOT / UTILITIES / NEARBY), each followed by a grid of 46px bordered radius-12 items with a check icon. **Only show what the listing has.** No crossed-out items. |
| **Price** | <ul><li>Price 34/700 and "{x} Lac per marla" (or PKR per sq ft for flats and shops).</li><li>PAYMENT table, same style as Details: asking price, price per marla, installments, token money, transfer at (CDA/RDA/registrar/society office).</li><li>"COMPARED WITH {AREA}" card: one line ("About 12% below the G-13 median."), a range bar (grey track, darker grey p25–p75 range, a black median tick, a yellow dot for this property), and a note "Lac per marla for Houses in G-13, checked in the last 90 days. Range a to b."</li><li>The numbers come from the market benchmark. Hide the card if there is no benchmark.</li></ul> |
| **Location** | <ul><li>Full width: address line, then a grid of map `1fr` and a nearby card 380px.</li><li>**Map:** Leaflet + OSM, 620px tall, radius 22, +/− zoom top-left, a yellow pin with a black outline at the property, numbered black pins for the nearby results.</li><li>**"What is nearby" card** (same card style):<ul><li>Search input "Search nearby: masjid, school, market…".</li><li>Category chips (selected one black): Masjids · Schools · Hospitals · Markets · Pharmacies · Parks · Banks · Bus stops.</li><li>A note line "3 results for "Masjids", nearest first (straight-line distance)" with "× Show the property" on the right, which recentres on the property.</li><li>Numbered result rows (radius 14, border): number dot, name 600 with the sub-area under it, distance on the right ("1.3 km" or "450 m").</li><li>Bottom: "Google Maps" and "Street View" small buttons.</li></ul></li><li>**Nearby data:**<ul><li>Query OpenStreetMap Overpass around the listing's lat/lng (radius 3 km) on the server.</li><li>Cache it in Redis for 7 days, keyed by listing id + category.</li><li>Never call Overpass from the browser.</li></ul></li></ul> |

### 7.4 Pakistani fields (Details tab)

| Group | Label | Source | Format |
|---|---|---|---|
| General | Listing no. | `Listing` short id | `LDS-10212` |
| | Property type | category + sub-type | `Residential · House` |
| | Address | `addressText`, `Locality.name` | `Street 3, DHA Phase 2 Sector A` |
| | City | `Region.name` | `Islamabad` |
| | Area | `sizeValue` + `sizeUnit`, `sizeSqft` | `1 Kanal (4,500 sq ft)` · `10 Marla (2,250 sq ft)` · flats/shops `1,650 sq ft` |
| | Bedrooms / Bathrooms | `bedrooms`, `bathrooms` | number |
| | Furnishing | new | Furnished / Semi-furnished / Unfurnished |
| Building (built property) | Year built, Building age | new `yearBuilt` | `2020`, age bucket: New / 1–5 / 6–10 / 10+ years |
| | Storeys | new | `2` (for flats: floor number "3rd of 8") |
| | Gas / Electricity / Water | new or amenities | `Sui gas connected` · `IESCO meter` (RWP: `IESCO`) · `CDA supply + bore` / `Bore` |
| Plot (land) | Possession, Corner, Park facing, Utilities in street | new flags | Yes / No |
| Legal | Papers | `ListingDocument.kind` | `Registry + intiqal` · `Transfer letter` · `Allotment letter` · `File` |
| | Approved by | new | `CDA` · `RDA` · `Society NOC` |
| | Possession | new | Yes / No |
| | Installments | new | Available / No |

**Formatting:**
- **Price:** under 1 Crore show `PKR 85 Lac`; at 1 Crore and above show `PKR 1.15 Crore` (card short form `1.15 Cr`). Price per marla is `49.0 Lac / marla`.
- **Sizes:** 1 Kanal = 20 Marla. Use `sizeSqft` from the DB for sq ft; don't hardcode a marla factor in the UI, because societies differ.
- **Phone:** shown as `0300 1234567`, stored and dialled as E.164 `+923001234567`.
- **WhatsApp draft:** "Assalam o alaikum, I saw your {title} in {locality} on LEADS (LDS-10212). Is it still available?"

**Schema gaps.** Raise these as one migration PR; don't fake the values:
- `Listing.category` today is `HOUSE | PLOT | FLAT | COMMERCIAL`. The buyer site needs `category` (RESIDENTIAL | COMMERCIAL | LAND) and `subType`.
- Missing columns: `yearBuilt`, `storeys`, `floor`, `furnishing`, `approvedBy`, `possession`, `installments`, `isCorner`, `isParkFacing`, `isBoulevard`.
- Features stay in `amenities[]`.

### 7.5 Similar homes (below every tab)
- Header: h2 "Similar homes" (30/700), then "See all", then ‹ › round 40px buttons on the right.
- 4 cards (§5.5) from the same city + category, nearest price first. Arrows page through them 4 at a time. "See all" opens search with the same city and category.

### 7.6 Mobile (< 860px)
- The sidebar moves under the content and stops being sticky; the tab bar scrolls horizontally; the Details tables become 1 column; the gallery is 300px tall.
- A fixed bottom bar holds 3 buttons: Show number (dark) · WhatsApp (outline) · Visit (yellow).

### 7.7 SEO for the detail page
- `generateMetadata`:
  - title "{H1} | LEADS" (≤ 60 chars, fall back to the short title)
  - description "{price}, {size}, {beds} bed in {locality}, {city}. Checked by LEADS: visited, papers seen."
  - canonical `/property/{slug}`
  - OG image = first photo
- JSON-LD `@graph`: `RealEstateListing` (name, url, datePosted, image[], `offers: {Offer, price, priceCurrency: "PKR"}`, `address: PostalAddress`, `geo`), plus a `BreadcrumbList` matching the breadcrumb. No fake ratings.
- SOLD / PAUSED listings: keep the page with a "This property is sold" banner, take it out of the sitemap, and add `noindex` after 30 days.
- ISR `revalidate: 3600`; call `revalidatePath` when the listing changes.

## 8. About and Contact (from the LEADS canvas)

**`/about`:**
- Hero: eyebrow "About LEADS", h1 "We check the property, so buyers in Islamabad and Rawalpindi **don't have to guess.**", and a right-hand paragraph.
- KPI row (listings, areas, cities, PKR 0 fee) from the DB.
- "How a listing gets checked": 4 step cards (`--b-g1`, radius 20, numbered yellow 36px tile).
- "What we promise buyers": the trust strip.
- **FAQs** (`id="faq"`):
  - Sticky left column with the heading and a segmented control (Buying / Checks / Account), plus "Didn't find it? Ask our team" linking to `/contact`.
  - The accordion sits on the right.
  - Add `FAQPage` JSON-LD from the same array.
- Dark CTA band "Ready to look at checked homes?".

**`/contact`:**
- Heading block, then a grid of form card `1.35fr` and side column `.9fr`.
- The form card has a segmented control **Send a message | File a complaint**.
  - **Message:** name, mobile, email (optional), topic select (Buying a property, A listing, My account, Selling on LEADS, Something else), message.
  - **Complaint:**
    - Name, mobile, and "Complaint about" select: Wrong details on a listing, Property already sold, Seller asked for advance money, Seller was rude or misleading, Website or app problem, Something else.
    - Listing number (optional), "What happened?", and a consent checkbox: "LEADS may share this with the seller and pause the listing while we check."
  - **Validation:** name required; Pakistani mobile `^3\d{9}$` after stripping `+92`/`0`; message ≥ 5 chars; complaint ≥ 15 chars. Errors appear in the soft-yellow alert.
  - **Success:** the form is replaced by a confirmation with a reference number (`CMP-xxxxx` / `MSG-xxxxx`), and the complaint is saved for the admin console.
- **Side column:**
  - Contact cards for WhatsApp, Call, Email and Office. Values come from settings, not code.
  - "How we handle complaints" box: you get a reference straight away → we check within 48 hours → wrong listings are paused or removed and we tell you.

## 9. Accessibility and performance checklist

- One h1 per page; tabs use `role="tablist"` / `aria-selected`; chips use `aria-pressed`; modals trap focus and close on Esc; every icon-only button has an `aria-label`.
- Contrast: body text `--b-ink2` on white passes AA. Never yellow text on white.
- Lighthouse mobile targets for home and detail: Performance ≥ 90, Accessibility ≥ 95, SEO 100.
- Page weight:
  - The hero scene is inline SVG with CSS animation and no JS.
  - Load Leaflet only on the Location tab and the map view (`next/dynamic`, `ssr: false`).
  - Fonts via `next/font`; images via `next/image` with width and height set.

## 10. Done when

- [ ] The home page matches the canvas at 1440×900 and 1920×1080, with the hero above the fold.
- [ ] The detail page matches the TurkRealtors structure tab by tab (screens to compare against: Photos, Overview, Details, Location), in LEADS colours and with Pakistani fields.
- [ ] No red/pink/gradient anywhere (`grep -ri "#d9222\|red\|gradient" src/features/buyer` returns nothing relevant).
- [ ] All data comes from the DB/seed, and no listing literals sit in components.
- [ ] Contact actions are gated by phone verification, and seller numbers are never in the initial HTML.
- [ ] `ROUTES.md` and `SEO.md` are updated for the new buyer routes.
- [ ] Typecheck, lint and tests pass; there is a Playwright test for: open a listing → switch tabs → Show number → gate → number shown.
