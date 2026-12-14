# SCREENS — what each page shows, where the data comes from, every state

Each screen lists: route · reference file · layout · data (API) · actions · states · exact copy.
Reference files in `design/screens/` are rendered HTML (open in a browser) and `design/png/` has light + dark screenshots. Match them pixel-close: spacing, sizes, order, copy. Demo data in the files is fake; real data comes from API.md.

## 0. Global rules

- **Layout width:** app content max 1200px, padding 28px 24px 64px (16px sides under 860px), vertical gap 20px between blocks.
- **Copy:** short, plain English, the way a Pakistani property owner talks. No "leverage", "seamless", "unlock". Roman Urdu only inside quoted buyer replies.
- **Numbers:** mono font. `formatPkr(n)`: ≥ 1 Cr → `3.1 Cr` (1 decimal, drop `.0`); ≥ 1 Lac → `85 Lac`; else `PKR 45,000`. Full form in inputs uses Pakistani grouping `2,40,00,000`. Budget range → `2.8–3.2 Cr`.
- **Dates:** relative under 24 h (`12 min`, `5 h`), then `Yesterday`, then `13 Nov`, then `13 Nov 2025` if not this year. Timezone Asia/Karachi.
- **Loading:** skeleton rows/cells in `--surface-2` at the exact final sizes (no spinners on pages, no layout shift). Buttons show their own spinner.
- **Errors:** page-level fetch error → a Note (warn) at the top of the content with "Couldn't load this. Try again" + retry button. Field errors inline (see COMPONENTS → Input).
- **Empty:** every list has an Empty state (copy below).
- **Balance:** see COMPONENTS → Section card. No half-empty columns.
- **A11y:** one `h1` per page (the PageHeader title), landmarks (`header`, `main`, `nav`), visible focus ring (2.5px `--m`, 2px offset), all icon buttons have `aria-label`, contrast AA in both themes.
- **Data fetching:** Server Components fetch on the server (forward the session cookie); mutations are client actions with optimistic UI where noted. Revalidate the page after mutations (`router.refresh()`).

---

## A. Marketing

### A1. Landing — `/` — `screens/landing.html`, source `source/Sell.dc.html`
Already designed and approved. Sections in order: header (logo, How it works, Pricing, For agencies, FAQ, lamp, Log in, List your property) → hero (headline + isometric neighbourhood story, 6 steps, auto-loop) → **inbox tray** under the scene (2 dashed slots that fill at step 4) → van flow bar → pain → how it works (4 steps) → lead phone mock → 60-day promise slider → pricing (3 plans) → for agencies (Owner/Agency tabs) → FAQ → final CTA with flipping FOR SALE → SOLD sign → footer with SEO area links → Ghar.
Rebuild as React (not the dc runtime). Geometry + timings are in the source file (`buildScene`, `durations`, `loopHomes`, `keepIn`). Pricing numbers come from `GET /api/package-plans`.
SEO: metadata (title "Sell your property in Islamabad and Rawalpindi | LEADS"), JSON-LD Organization + Service + FAQPage, sitemap, robots, area links to `/sell/[city]/[area]`.

## B. Auth (layout: logo, "← Back to site", lamp; centred card max 470px; Ghar bottom-right)

### B1. Log in — `/login` — `screens/auth-login.html`
Tabs: **Log in** | Create account. Title "Welcome back." Sub "Log in to see your leads."
Fields: Email (`type=email`, autocomplete `email`), Password (show/hide eye; Ghar closes his eyes while focused unless shown). Row: "Keep me logged in" (checked) · "Forgot password?" → `/forgot-password`. Button **Log in** (primary, full). Footer "New to LEADS? Create a free account" → `/signup`.
API `POST /api/auth/login`. Errors: empty → field errors; 401 → banner "That email and password do not match."; 423 → banner "Too many tries. Try again at 4:35 pm."; 403 requiresPhoneVerification → `/signup/verify`.
Query notes: `reset=done` → quiet Note "Password changed. Log in with the new one."; `verified=email` → "Email confirmed."

### B2. Sign up · account type — `/signup` — `screens/auth-signup-type.html`
Stepper (3 bars: Account type · Your details · Verify). Title "Who's listing?" Sub "Pick one. You can't mix both in one account." Three radio cards (an **Agent** card, "I sell for clients on my own.", sits between these two): **Owner** "I'm selling my own house or plot." / **Agency** "We list many properties for clients." Button "Continue as an owner|an agency" → `/signup/details?type=seller|agency`.

### B3. Sign up · details — `/signup/details` — `screens/auth-signup-details.html`
Title "About you." / "About your agency." Sub "We'll send a 6-digit code to your WhatsApp to check the number."
Fields: Agency name (agency only) · Your full name · Email · WhatsApp number (`+92` prefix, `inputmode=numeric`) · Password (≥8 with a number; strength meter: 4 bars, labels Too weak/Okay/Good/Strong, colours `--err`, `--m-mid`, `--m`, `--ink`) · checkbox "I agree to the Terms and Privacy policy". Button **Send me the code**. Footer "← Change account type".
API `POST /api/auth/register` → `/signup/verify`. 409 email/phone → field error "This email already has an account. Log in?" (link).

### B4. Verify — `/signup/verify` — `screens/auth-verify.html`
Title "Check WhatsApp." Sub "We sent a 6-digit code to **+92 300 1234567**. Wrong number?" (→ `/settings#profile` after login, or back to details during signup).
6 boxes (64px h, mono 28px), auto-advance, backspace goes back, paste fills all, auto-submits when full. Button **Verify**. "New code in 0:30" → becomes link "Send a new code".
API `verify-phone`, `resend-otp`. Wrong code → boxes turn `--err`, clear, banner "That code didn't match. Try again, or send a new one."
Success → `/dashboard` (Welcome state).

### B5. Forgot / reset / verify-email — `screens/auth-forgot.html`, `screens/auth-reset.html`, `screens/auth-verify-email.html`
Same card. Forgot: Email + "Send reset link" → always "If that email has an account, we sent a link. Check your inbox." Reset: New password + Repeat + strength meter → `/login?reset=done`; bad token → Note warn "This link has expired." + button "Send a new link". Verify-email: spinner line "Confirming your email…" then redirect.

### B6. Waiting for approval — `/waiting`
Agents and agencies, until staff approve them. Title "We're checking your account.", their name, WhatsApp number and office, button "Change my details", Log out.

## C. App (layout: AppRail, AppHeader, PageTransition, content, MobileTabBar, Ghar)

Reference files: `screens/ag-<key>.html` (Agency) and `screens/ow-<key>.html` (Owner); keys: welcome, overview, leads, lead, report, listings, add, status, packages, buy, checkout, paid, notifications, settings. Navigation and motion: `prototype/`.

### C0. Agent / Agency vs Owner — the only differences

Agents behave like agencies in the table below (they list for other people); only the labels differ ("Agent" vs "Agency"). Agency profiles also carry office address, office phone and office hours, shown at the bottom of the profile form. New agents and agencies see a "Waiting for approval" screen (profile and notifications only) until staff approve them.

| Screen | Agency | Owner |
|---|---|---|
| Rail footer / header breadcrumb | agency name · "Agency" (agent: person's name · "Agent") | person's name · "Owner" |
| Overview hero | totals across all active packages + one row per package | the single package + Started / Day N of 60 / Ends |
| Overview bottom | "Your listings" table | "Your property" card |
| Leads table | has a Listing column + "All listings" filter | no Listing column, no listing filter |
| Listings | status filter tabs, many rows | no tabs; one row + "Selling another property? Add another" card |
| Add listing | extra field **Owner's name** ("Only our team sees this. Agencies list on behalf of an owner.") | — |
| Buy leads step 1 | grid of live listings | the one live listing, preselected |
| Settings · Profile | Agency name + Your name (contact person) | Your name + City |
| Settings · Account | "Contact us if you need an owner account" | "…an agency account" |
| Notifications | listing review events for many listings | same types for the one listing |
Everything else (lead page, report, packages, checkout, payment result, notifications, welcome) is identical.

### C1. Welcome (first run) — `/dashboard` when `counts.listings = 0` — `screens/ag-welcome.html`
Title "Welcome, {first name}" sub "Three steps to your first lead."
Section with 3 rows (numbered 36px squares; current step yellow): 1 Add your property — "About 10 minutes. Photos, price and the ownership document." [Add listing] · 2 We check it — "Our team reviews it within 24 hours." [Waiting] · 3 Buy a lead package — "Pick how many buyers you want. Cashback for any we miss." [Waiting]. Steps tick as status changes (listing UNDER_REVIEW → step 2 current; APPROVED → step 3 current with [Buy leads]).
Two cards side by side, equal height: New leads (Empty "No leads yet. They show up here once your package starts.") · Listings (Empty "You haven't added a property yet." + Add listing).

### C2. Overview — `/dashboard` — `screens/ag-overview.html`, `screens/ow-overview.html`
PageHeader "Good morning|afternoon|evening, {first name}" (by Asia/Karachi hour: <12, <17, else) · sub = today's date · action **Buy leads** (primary, `zap` icon) → `/packages/buy`.
Row 1 (1.7fr / 1fr, equal height): `<PackageHero>` · `<CallCard>` (COMPONENTS → Dashboard widgets).
Row 2 (3 equal columns, equal height): `<WeekBars>` · `<PipelineBars>` · `<FollowUps>`.
Row 3: Agency `<ListingsTable>` (Property · Status · Package · Leads · action; `NEEDS_INFO` → [Add document], `REJECTED` → [Fix], `UNDER_REVIEW` → "Within 24 h", else [Open]) · Owner `<PropertyCard>`.
Data: `GET /api/dashboard/summary` (API.md) + `GET /api/listings/mine`.
Motion: on every visit numbers count up, bars grow (see PageTransition).
No active package: hero shows "No active package" + [Buy leads]; call card still shows waiting leads from past packages.

### C3. Leads — `/leads` — `screens/ag-leads.html`
PageHeader "Leads" sub "{total} delivered" · action **Export CSV** (secondary, upload icon).
Toolbar: Segmented `All · New · Contacted · Viewing · Won · Lost · Reported` with counts (`counts` from API) · right: listing filter (select, "All listings") + search ("Name or phone", debounce 300 ms). All filters write to the URL.
Table: Buyer · Listing · What they said · Budget · Received · Status · [Call][WhatsApp]. Row → `/leads/<id>`. Pagination footer "Showing 1–8 of 64" + Previous/Next (20 per page).
Empty per filter: All "No leads yet. They show up here once your package starts." · filtered "No leads match. Clear filters" (link).
Badge sync: marking a lead Contacted decrements the top-bar badge (optimistic).

### C4. Lead detail — `/leads/[id]` — `screens/ag-lead.html`
Header Section (row): avatar 56 + name 22px/700 + stage chip + phone (mono) · right **WhatsApp** (secondary) **Call** (primary).
Grid 1.7fr / 1fr, columns equal height:
- Left: **How they replied** (conversation bubbles: ours grey left, theirs yellow right, timestamps mono 11px; header right "WhatsApp" or "Property form") → **Activity** (rows: mono time + text, newest first, from `activity`) → **Your notes** (textarea fills the rest, autosave 800 ms with "Saved" hint; "Follow up on" date-time picker → `followUpAt`).
- Right: **Details** (dl: Listing · Budget · Buying in · How they came · Package · Received · Lead ID mono) → **Status** (5 radio cards New/Contacted/Viewing/Won/Lost, saves on click, optimistic) → **Something wrong with this lead?** "Report within 7 days" + [Report] (danger sm) → `?report=1`. After 7 days the button is hidden and text says "Reporting closed on 20 Nov". When reported: Status card disabled + Note "Under check. We'll reply within 48 hours."

### C5. Report a bad lead — `/leads/[id]?report=1` — `screens/ag-report.html`
Modal "Report a bad lead". Line "{buyer} · {listing}". "What went wrong?" 6 radio cards (reason values in API.md §1). "Details (optional)" textarea placeholder "e.g. He said he never got our message". Note "We check within 48 hours. If we agree, the lead goes back into your package." Footer: Cancel (ghost) · **Send report** (ink, disabled until a reason is picked).

### C6. Listings — `/listings` — `screens/ag-listings.html`
PageHeader "Listings" sub "3 live · 1 under review · 2 need action" · **Add listing** (primary).
Segmented `All · Live · Under review · Needs info · Rejected` (+ Draft, Paused, Sold appear only when count > 0).
Table: Property (pictogram/cover + title + locality) · Price · Status · Quality (`96%`, `--err` when < 85) · Leads · Added · action (Edit / View / Add document / Fix). Row → `/listings/<id>`.
Empty: "No listings yet." + Add listing.

### C7. Add / edit listing — `/listings/new`, `/listings/[id]/edit` — `screens/ag-add.html`
PageHeader back "← Listings", "Add listing" (or "Edit listing"), sub "Draft saved 2 min ago" (live), actions **Save draft** (secondary) **Submit for review** (primary; disabled until quality passes; `aria-describedby` → the strip).
1. **QualityStrip** (from `quality.checks`).
2. **Property** Section: Type segmented (House/Plot/Flat/Commercial → `category`) · row of 4: Size (+unit suffix select Marla/Kanal/Sq ft) · Bedrooms · Bathrooms (hidden for Plot) · Price (`PKR` prefix, Pakistani grouping) · row of 2: City (Islamabad/Rawalpindi) · Area and block (combobox `GET /api/localities`, hint = benchmark "Similar 8 Marla houses in B-17 list for PKR 2.1–2.6 Cr." when available) · Description textarea.
3. Two equal-height cards: **Photos** (grid 4, uploaded thumbs with ✕ and drag handle, dashed "Add photos" tile, counter "3 of 5 minimum", error line when < 5) · **Ownership document** (dashed drop zone filling the card: "Registry, transfer or allotment letter" + "PDF or photo · 10 MB · only our team sees it"; after upload shows file name + Replace).
Autosave every change (debounced). Submitting an APPROVED listing → confirm "Editing a live listing sends it back to review. Leads pause until it's approved." 

### C8. Listing status — `/listings/[id]` — `screens/ag-status.html`
Header Section: pictogram 52 + title 22px + status chip + "B-17, Islamabad · PKR 2.4 Cr" · [Edit listing].
StatusTimeline: Submitted · In review · (Needs info | Rejected | Live) with dates.
**What to fix** Section (only for NEEDS_INFO / REJECTED): first a Note with the reviewer's message ("Note from our team", quoted, "LEADS review team · 5 Nov, 4:10 pm"), then one warn Note per failing check with its action button (Upload / Replace / Edit). For APPROVED show instead a **Performance** Section: leads delivered, active package, quality score.
**What each status means** table (all 7 statuses, copy as in the reference).

### C9. Packages — `/packages` — `screens/ag-packages.html`
PageHeader "Packages" sub "One package per listing · 60 days each" · **Buy leads**.
StatStrip: Active packages · Delivered (sum, bar) · Reports under check · Cashback paid so far (`N leads`).
**Active** table: Listing · Package (`Growth · 100`) · Delivered (`64 / 100` + % + bar) · Window (`8 Oct – 6 Dec`) · Days left · Status chip. Queued (paid, starts later) rows show "Starts 6 Dec".
Note (y): "Cashback. If a package ends with fewer leads than you bought, we refund every missing lead at the price you paid. Paid within 7 days of the end date."
**Past** table: Package (+ listing) · Window · Delivered · Status · Cashback chip.
Empty active: "No active package. Buy leads for a live listing." + button.

### C10. Buy leads — `/packages/buy` — `screens/ag-buy.html`
Back "← Packages". Title "Buy leads" sub "Pay for buyers who said yes. Cashback for any we miss in 60 days."
1. **Which listing?** (header right: "Only live listings · a new package starts after the current one ends") — 3-column grid of radio cards (pictogram, title, locality, right meta "Active ends 6 Dec" or "No package"). Only APPROVED listings. None → Empty "You need a live listing first." + Add listing.
2. **How many leads?** — 3 plan cards from `GET /api/package-plans`: name, big count (40px/900), `PKR [price]`, "PKR [per lead] per lead · 60 days". Selected: ink border + `--m-tint` glow.
3. **Summary bar** Section: left "Growth · 100 leads · 10 Marla house, G-13/2 · starts today|6 Dec" + total (22px mono) · right **Continue to payment** (lg) → `POST /api/orders` → `/checkout/<id>`.

### C11. Payment — `/checkout/[orderId]` — `screens/ag-checkout.html`
Back "← Buy leads". Title "Payment" sub "{plan} package · {n} leads".
Grid 1fr / 360px, equal height:
- Left **Pay with**: 4 radio cards (Debit or credit card · JazzCash · Easypaisa · Bank transfer) + method form (card: number, expiry, CVC, name — only if the provider uses embedded fields; with a hosted page show just the radio list).
- Right **Order**: dl (Listing, Package, Window, Price, Tax) · Total · "What happens next" (Today / Within 48 h / Day 60) · checkbox terms · **Pay PKR [total]** (lg, lock icon) pinned to the bottom · "Leads start arriving within 48 hours."
API `POST /api/orders/[id]/pay` → redirect. Bank transfer → replace form with account details + reference + "We'll confirm within 1 working day."

### C12. Payment result — `/checkout/[orderId]/return` — `screens/ag-paid.html`
Centered card: polling line "Confirming your payment…" → success: check tile, "Payment received", "Growth · 100 leads for 10 Marla house starts today." [Go to packages] · failure: warn Note + [Try again] → `/checkout/<id>`.

### C13. Notifications — `/notifications` — `screens/ag-notifications.html`
PageHeader "Notifications" sub "{unread} unread" · **Mark all as read** (sm).
Segmented All / Leads / Listings / Package. One Section, groups "Today / Yesterday / Earlier" (mono 12px caps). Row: 38px icon tile (yellow when unread), title (700 when unread), body 13px, time mono right. Unread row bg `--m-soft`. Click → mark read + go to `href`. Infinite scroll by cursor.
Empty: "Nothing new."

### C14. Settings — `/settings` — `screens/ag-settings.html`
PageHeader "Settings" sub "{displayName} · {Agency|Owner} account". Stacked Sections:
- **Profile** [Save]: Agency name (agency) / Your name · Your name (agency contact person) · WhatsApp number (+92; hint "Leads are sent here."; change → re-verify) · Email (hint "You log in with this."; change → verify link).
- **Your office** (agency only, at the bottom of Profile): address, phone, hours.
- **Notifications** (switches, instant save): New lead on WhatsApp · Daily summary (9 am) · Listing updates · Email copies · Package ending (3 days before).
- **Password**: Current · New · Repeat → [Change password].
- **Account**: "Account type: Agency" + "Can't be changed. Contact us if you need an owner account." · [Delete account] (danger) → confirm modal with password; blocked with message when an order is active.

### C15. Visits — `/visits`
PageHeader "Visits" sub "Buyers who want to see your property". **Coming up** (soonest first): when, buyer with phone, property, note, status, Confirm / Cancel. **Past** below, read only. Empty: "No visits coming up."

## D. Admin lists (all 20, one layout: `ResourceTable`)

Top to bottom:
1. Title, then Export (PDF or CSV) and Add.
2. Stat boxes: Total first, then the types that add up to it, Active and Blocked at the far right. "More stats" adds the same boxes in the same rows, one per filter choice too, without headings; Active and Blocked stay last.
3. Tabs with counts; "Deleted" is last on lists that can restore.
4. Filter card: Search, up to three filters, More Filters, Clear. Filters live in the URL (`f_<key>`).
5. Columns: tick what to show; greyed ones always stay. Remembered in the browser per list.
6. Table: tick box, S.No, ID, title, the main fields, Status (a dropdown such as Active / Blocked), Actions fixed on the right. One fact per column. It scrolls sideways when it is wider than the page.
7. Records count, Records Per Page, page buttons.

Row buttons are the same on every row: Permissions (users) or Photos (listings), View, Edit, the list's own action (Review, Invite, Run), Delete. One that can't be used on a row stays, greyed, and its tooltip says why. View opens every field in a dialog; Edit opens the same form as Add. Dropdown choices are A to Z; number steps (prices, distances) go from small to large.

A new list needs a config in `src/features/admin/<list>/config.ts`, a service that returns `ListResult`, and one line in `src/features/admin/registry.ts`. `test/integration/admin-lists.test.ts` then runs all its tabs, sorts and filters.
