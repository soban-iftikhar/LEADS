# ROUTES — every page URL, guard, redirect and callback

Frozen. Do not rename, add or remove a route without updating this file and API.md in the same PR.
Paths are Next.js App Router paths inside `leads-app/app/`.

## 1. Conventions

- All app URLs are lowercase, kebab-case, no trailing slash.
- IDs in URLs are the UUIDs from the database (`Lead.id`, `Listing.id`, `Order.id`). Public listing pages use `Listing.slug`.
- `APP_URL` = public origin from env (`https://leads.pk` in prod, `http://localhost:3000` in dev). Every link we send out (email, WhatsApp) is built from `APP_URL`.
- Signed-out users who open a guarded page go to `/login?next=<encoded original path>`. After login, redirect to `next` only if it starts with `/` and not `//` (open-redirect guard); else `/dashboard`.
- Role guard: customer pages need `role ∈ {CUSTOMER_SELLER, CUSTOMER_AGENCY}`. Wrong role → `/` (buyer) or `/admin` (admin).
- Phone not verified (`User.phoneVerifiedAt = null`) → every customer page redirects to `/signup/verify`.

## 2. Page routes

| # | Route | File | Screen (design) | Guard | Notes |
|---|---|---|---|---|---|
| 1 | `/` | `app/(marketing)/page.tsx` | `screens/landing.html` | public | Seller/agency landing. Signed-in customer still sees it; header shows "Dashboard" instead of "Log in". |
| 2 | `/sell/[city]/[area]` | `app/(marketing)/sell/[city]/[area]/page.tsx` | landing sections | public | SEO area pages, e.g. `/sell/islamabad/g-13`. `city` ∈ `islamabad`, `rawalpindi`. `area` = `Locality.slug`. 404 if unknown. Stub content for now. |
| 3 | `/login` | `app/(auth)/login/page.tsx` | `screens/auth-login.html` | guest only | Email + password. Signed-in → `/dashboard`. Query: `next`, `reset=done`, `verified=email`. |
| 4 | `/signup` | `app/(auth)/signup/page.tsx` | `screens/auth-signup-type.html` | guest only | Step 1: Owner or Agency. Query `type=seller|agency` preselects. |
| 5 | `/signup/details` | `app/(auth)/signup/details/page.tsx` | `screens/auth-signup-details.html` | guest only | Step 2. Requires `type` query; missing → `/signup`. |
| 6 | `/signup/verify` | `app/(auth)/signup/verify/page.tsx` | `screens/auth-verify.html` | signed in, phone NOT verified | Step 3: 6-digit WhatsApp code. Verified → `/dashboard`. |
| 7 | `/forgot-password` | `app/(auth)/forgot-password/page.tsx` | (auth card, 1 email field) | guest only | Always shows "If that email exists, we sent a link." |
| 8 | `/reset-password` | `app/(auth)/reset-password/page.tsx` | (auth card, 2 password fields) | public | **Callback.** Query `token` (raw). Invalid/expired → show error + link to `/forgot-password`. Success → `/login?reset=done`. |
| 9 | `/verify-email` | `app/(auth)/verify-email/page.tsx` | (auth card, result) | public | **Callback.** Query `token`. Calls `POST /api/auth/verify-email` on load. Then → `/dashboard` (signed in) or `/login?verified=email`. |
| 10 | `/dashboard` | `app/(app)/dashboard/page.tsx` | `screens/ag-overview.html` / `screens/ag-welcome.html` | customer | Shows **Welcome** (first-run) when the customer has 0 listings, else **Overview**. Same URL. |
| 11 | `/leads` | `app/(app)/leads/page.tsx` | `screens/ag-leads.html` | customer | Query: `stage` (`new|contacted|viewing|won|lost|reported`), `listing` (Listing.id), `q`, `page` (1-based). Filters live in the URL so they survive refresh and back. |
| 12 | `/leads/[id]` | `app/(app)/leads/[id]/page.tsx` | `screens/ag-lead.html` | customer, owns lead | 404 if not found or not yours (never 403, don't leak existence). |
| 13 | `/leads/[id]?report=1` | same page | `screens/ag-report.html` | customer, owns lead | Opens the Report modal on top. Closing removes the query param (`router.replace`). |
| 14 | `/listings` | `app/(app)/listings/page.tsx` | `screens/ag-listings.html` | customer | Query: `status` (`live|review|info|rejected|draft|paused|sold`). |
| 15 | `/listings/new` | `app/(app)/listings/new/page.tsx` | `screens/ag-add.html` | customer | On first change: `POST /api/listings` creates a DRAFT, then `router.replace('/listings/<id>/edit')`. |
| 16 | `/listings/[id]/edit` | `app/(app)/listings/[id]/edit/page.tsx` | `screens/ag-add.html` | customer, owns listing | Same form, autosaves (debounce 800 ms). Editable when status ∈ DRAFT, NEEDS_INFO, REJECTED, APPROVED, PAUSED. Editing an APPROVED listing sends it back to UNDER_REVIEW on submit (warn first). |
| 17 | `/listings/[id]` | `app/(app)/listings/[id]/page.tsx` | `screens/ag-status.html` | customer, owns listing | Status page: timeline, what to fix, review note. |
| 18 | `/packages` | `app/(app)/packages/page.tsx` | `screens/ag-packages.html` | customer | Active + past orders. |
| 19 | `/packages/buy` | `app/(app)/packages/buy/page.tsx` | `screens/ag-buy.html` | customer | Query `listing` preselects a listing; `plan` preselects a plan. Only APPROVED listings selectable. |
| 20 | `/checkout/[orderId]` | `app/(app)/checkout/[orderId]/page.tsx` | `screens/ag-checkout.html` | customer, owns order, status PENDING_PAYMENT | Order not pending → `/packages`. Query `cancelled=1` shows a quiet note "Payment cancelled. You can try again." |
| 21 | `/checkout/[orderId]/return` | `app/(app)/checkout/[orderId]/return/page.tsx` | (result card) | customer, owns order | **Callback** from the payment provider. Never trusts query params: polls `GET /api/orders/[id]` every 2 s (max 30 s) until `status = ACTIVE` → "Payment received" + button to `/packages`; `FAILED` → back to `/checkout/[id]` with error. |
| 22 | `/notifications` | `app/(app)/notifications/page.tsx` | `screens/ag-notifications.html` | customer | Query `type` (`lead|listing|package`). |
| 23 | `/settings` | `app/(app)/settings/page.tsx` | `screens/ag-settings.html` | customer | Single page, sections anchored: `#profile`, `#notifications`, `#password`, `#account`. |
| 24 | `/property/[slug]` | buyer side | — | public | **Reserved** (buyer catalog, not in this handoff). Our WhatsApp messages link here. |
| 25 | `/f/[token]` | buyer side | — | public | **Reserved** buyer interest / prospect form (`FormLink`, raw token in URL). Not in this handoff. |
| 26 | `/admin/*` | admin | — | ADMIN | **Reserved**, separate handoff. |

Route groups: `(marketing)` has the marketing header/footer, `(auth)` has the auth header (logo, "Back to site", lamp), `(app)` has the left rail + slim header + page transition + mobile tab bar + Ghar.

`proxy.ts` matcher must become: `['/dashboard/:path*', '/leads/:path*', '/listings/:path*', '/packages/:path*', '/checkout/:path*', '/notifications/:path*', '/settings/:path*', '/signup/verify']`.

## 3. App navigation (left rail + mobile tab bar)

| Rail item (icon) | Label | Href | Active when path starts with | Badge |
|---|---|---|---|---|
| `dash` | Overview | `/dashboard` | `/dashboard` | — |
| `inbox` | Leads | `/leads` | `/leads` | `me.counts.newLeads` (hide at 0) |
| `home` | Listings | `/listings` | `/listings` | — |
| `box` | Packages | `/packages` | `/packages`, `/checkout` | — |
| `bell` | Notifications | `/notifications` | `/notifications` | `me.counts.unreadNotifications` |
| `gear` | Settings | `/settings` | `/settings` | — |
| `plus` (yellow, under a divider) | Add listing | `/listings/new` | — | — |
| footer | Collapse / Expand | toggles rail, saved in `localStorage['leads-rail']` | — | — |
| footer | avatar + account name + kind | `/settings` | — | — |

Header (slim, 72px): breadcrumb (account name small, page title), search, bell (`/notifications`), lamp.
Mobile (< 860px): rail hidden; bottom tab bar with Overview, Leads, Listings, Packages, Account (`/settings`).

## 4. Outbound links and callbacks (the URLs we send to people and providers)

| What | URL | Built by | Expires |
|---|---|---|---|
| Email verification | `${APP_URL}/verify-email?token=<raw>` | backend on register + on email change | 24 h, single use (`TokenType.EMAIL_VERIFY`) |
| Password reset | `${APP_URL}/reset-password?token=<raw>` | backend on forgot-password | 30 min, single use (`TokenType.PASSWORD_RESET`) |
| Phone OTP | 6 digits sent on WhatsApp, entered on `/signup/verify` | backend on register / resend | 10 min, 5 attempts (`TokenType.PHONE_OTP`) |
| Payment redirect (out) | provider hosted page, `redirectUrl` from `POST /api/orders/[id]/pay` | backend | provider default |
| Payment return (in) | `${APP_URL}/checkout/<orderId>/return` | given to provider as success/return URL | — |
| Payment cancel (in) | `${APP_URL}/checkout/<orderId>?cancelled=1` | given to provider as cancel URL | — |
| Payment webhook (server) | `POST ${APP_URL}/api/payments/webhook/<provider>` | provider → backend; verify signature | — |
| WhatsApp webhook (server) | `GET/POST ${APP_URL}/api/webhook/whatsapp` | Meta Cloud API (exists) | — |
| "New lead" WhatsApp to customer | message text ends with `${APP_URL}/leads/<leadId>` | backend (template `LEAD_DELIVERED`) | — |
| Listing link in buyer WhatsApp | `${APP_URL}/property/<slug>` | backend campaign | — |
| Buyer form link | `${APP_URL}/f/<rawToken>` | backend (`FormLink`) | `FormLink.expiresAt` |

## 5. Links the UI builds (client side)

| Button | Href | Rule |
|---|---|---|
| Call | `tel:+92XXXXXXXXXX` | From `phone` (E.164 without spaces). |
| WhatsApp | `https://wa.me/92XXXXXXXXXX?text=<encodeURIComponent(draft)>` | Draft: `Assalam o alaikum <first name>, this is <displayName> from LEADS about the <listing title> in <locality>.` Opens in new tab, `rel="noopener"`. |
| Export CSV | `/api/leads/export.csv?<same filters as page>` | Download, not fetch. |
| Back links ("← Leads") | parent route, keeps its query (use `router.back()` when history exists, else the parent href). |

## 6. Redirect map (after actions)

| Action | Success → | Failure |
|---|---|---|
| Login | `next` or `/dashboard` | stay, banner "That email and password do not match." |
| Login, phone not verified | `/signup/verify` (OTP auto-sent) | — |
| Register (step 2) | `/signup/verify` | stay, field errors |
| Verify phone | `/dashboard` | stay, boxes cleared, banner |
| Logout | `/login` | — |
| Create listing (first edit) | `/listings/<id>/edit` (replace) | toast |
| Submit listing | `/listings/<id>` (status page) | stay, quality strip shows failing checks |
| Create order (Buy) | `/checkout/<orderId>` | stay, banner |
| Pay | provider `redirectUrl` (or bank instructions inline) | stay, banner |
| Report lead | close modal, lead chip → "Reported", toast "Report sent. We'll check within 48 hours." | modal stays, error inline |
| Delete account | `/` after confirm dialog | — |
