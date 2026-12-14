# API — the contract between the UI and the backend

Frozen contract. The UI calls exactly these endpoints with exactly these shapes. The backend implements them against `leads-app/prisma/schema.prisma`. Any change goes into this file first, in the same PR as the code.

> Status today: most `/api/auth/*` and `/api/listings/*` routes in the repo still use the **legacy** tables (`legacyUser`, `sellerId`, `DELETED`). They must be rewritten to this contract and the new schema. Routes marked **NEW** don't exist yet.

## 0. Rules for every endpoint

- Base: `/api/...` on whichever site calls it (one app serves `leads.pk`, `sell.leads.pk`, `app.leads.pk`; see PORTALS_AND_ACCESS.md). JSON in, JSON out (except uploads and CSV). Writes must come from one of the three site origins.
- Auth: two audiences, each with its own host-only httpOnly cookies. **Panel** (`app.leads.pk`): access JWT `__Host-leads_p` (15 min) + refresh `__Secure-leads_p_rt` (Path `/api/auth`). **Buyer** (`leads.pk`): `__Host-leads_b` + `__Secure-leads_b_rt` (Path `/api/buyer/auth`). Dev names drop the prefix. The JWT `aud` is `panel` or `buyer`; every endpoint declares its audience and refuses the other one with `401`, whatever the host. `SameSite=Lax`, `Secure` in prod, 30 days with "Keep me logged in", else browser session. No tokens in localStorage.
- Envelope (already in `src/server/http/response.ts`):
  - success → `{ "success": true, "data": <payload> }`
  - error → `{ "success": false, "message": "<human sentence>", "errors": { "<field>": "<message>" } | null }`
- Status codes: `200` ok · `201` created · `204` no body · `400` bad input shape · `401` not signed in · `403` signed in but missing the permission · `404` not found **or not yours** · `409` conflict (duplicate / wrong state) · `422` validation (field errors in `errors`) · `429` rate limited (`Retry-After` header) · `500`.
- Money: PKR integers. `BigInt` columns are sent as **strings** (`"31000000"`). UI formats with `formatPkr()` → `"3.1 Cr"`, `"85 Lac"`, `"PKR 2,40,00,000"` (see SCREENS.md §0).
- Dates: ISO 8601 UTC strings. UI shows `Asia/Karachi`.
- Phones: send/receive `"03001234567"` (11 digits, local) on inputs; responses give `phone` as `"+923001234567"` (only to the owner of the lead) and `phoneMasked` `"+92 300 •••4567"` where full access isn't allowed.
- Lists: `?page=1&pageSize=20` (max 100). Response `{ items, total, page, pageSize }` (+ `counts` where noted).
- Validation: zod schemas in `src/server/modules/<module>/schema.ts`, shared with the client forms (same messages).
- Every mutating route is rate limited and writes an `ops.audit_log` row.
- Permissions (panel): each user has per-module action grants (`user_permissions`, see PORTALS_AND_ACCESS.md §3). Every panel endpoint names one `module:action` (e.g. `leads:view`, `listings:approve`); missing it → `403`. `viewAll` widens a list from the caller's own rows to everyone's; without it, other people's rows are `404`. Owners, agents and agencies can never hold `viewAll` or staff-only modules. The super admin holds everything and is never listed or counted.
- Account state: `PENDING_APPROVAL` (new agents/agencies) may sign in but only reach `profile` and `notifications`; `SUSPENDED` (shown as "Disabled") cannot sign in.

## 1. Enums → UI labels (single mapping, `src/lib/labels.ts`)

| Enum | Value | Label | Chip class |
|---|---|---|---|
| ListingStatus | DRAFT | Draft | `c-draft` |
| | UNDER_REVIEW | Under review | `c-review` |
| | NEEDS_INFO | Needs info | `c-info` |
| | APPROVED | Live | `c-live` |
| | REJECTED | Rejected | `c-rej` |
| | PAUSED | Paused | `c-review` |
| | SOLD | Sold | `c-sold` |
| | ARCHIVED | (hidden from customer lists) | — |
| CustomerStage | NEW | New | `c-new` |
| | CONTACTED | Contacted | `c-cont` |
| | VIEWING | Viewing | `c-visit` |
| | CLOSED_WON | Won | `c-deal` |
| | CLOSED_LOST | Lost | `c-lost` |
| LeadStatus | REPORTED | Reported (replaces stage chip) | `c-bad` |
| | REPORT_UPHELD | Refunded (replaces stage chip) | `c-lost` |
| | REPORT_REJECTED | stage chip + note "Report not accepted" | — |
| LeadSource | CAMPAIGN_REPLY | WhatsApp reply | — |
| | CAMPAIGN_FORM | Property form | — |
| | BUYER_INQUIRY | Asked on LEADS | — |
| OrderStatus | PENDING_PAYMENT | Awaiting payment | `c-draft` |
| | ACTIVE | Active | `c-live` |
| | COMPLETED | Completed | `c-cont` |
| | EXPIRED | Expired | `c-cont` |
| | CANCELLED | Cancelled | `c-lost` |
| CashbackStatus | PENDING | Cashback pending | `c-review` |
| | PAID | Paid · N leads | `c-live` |
| | FAILED | Cashback failed, we're on it | `c-info` |
| CustomerKind | SELLER | Owner | — |
| | AGENCY | Agency | — |
| Report reason (string) | WRONG_NUMBER | Wrong number | — |
| | NEVER_REPLIED | Says they never replied | — |
| | NOT_BUYING | Not looking to buy | — |
| | IS_AGENT | Is an agent, not a buyer | — |
| | DUPLICATE | Duplicate of another lead | — |
| | OTHER | Other | — |

## 2. Shared shapes (TypeScript, `src/types/api.ts`)

```ts
type Pkr = string;                       // BigInt as string
type Me = {
  user: { id: string; email: string; kind: 'OWNER'|'AGENT'|'AGENCY'|'STAFF'; phoneMasked: string | null;
          emailVerified: boolean; phoneVerified: boolean };
  customer: { kind: 'OWNER'|'AGENT'|'AGENCY'; displayName: string; contactPerson: string | null; initials: string };
  counts: { newLeads: number; unreadNotifications: number; listings: number };
};
type ListingCard = {
  id: string; slug: string; title: string;            // "10 Marla house"
  category: 'HOUSE'|'PLOT'|'FLAT'|'COMMERCIAL';
  locality: { id: string; name: string; regionName: string };  // "G-13/2", "Islamabad"
  pricePkr: Pkr; sizeValue: string; sizeUnit: 'MARLA'|'KANAL'|'SQFT'|'SQYD';
  status: ListingStatus; qualityScore: number | null; // 0–100
  leadCount: number; createdAt: string;
  activeOrder: { id: string; planName: string; leadCount: number; deliveredCount: number; windowEndsAt: string; daysLeft: number } | null;
  coverUrl: string | null;
};
type LeadListItem = {
  id: string; buyerName: string; initials: string; phone: string;      // owner sees full phone
  listing: { id: string; title: string; localityName: string };
  said: string | null;                                // last inbound message body or "Filled in the property form"
  budgetMinPkr: Pkr | null; budgetMaxPkr: Pkr | null; timeline: string | null;
  source: LeadSource; customerStage: CustomerStage; status: LeadStatus; deliveredAt: string;
};
type OrderCard = {
  id: string; status: OrderStatus; planName: string; leadCount: number; deliveredCount: number;
  pricePkr: Pkr; pricePerLeadPkr: Pkr;
  windowStartsAt: string | null; windowEndsAt: string | null; daysLeft: number | null;
  listing: { id: string; title: string; localityName: string; category: string };
  cashback: { status: CashbackStatus; undeliveredCount: number; amountPkr: Pkr; paidAt: string | null } | null;
};
type QualityCheck = { key: string; label: string; passed: boolean; hint: string | null };
```

## 3. Endpoints

### Auth (`src/server/modules/auth`)

| Method & path | Body | 2xx data | Errors | Used by |
|---|---|---|---|---|
| `POST /api/auth/register` | `{ kind: 'OWNER'|'AGENT'|'AGENCY', displayName, contactPerson? (agency), officeAddress?, officePhone?, officeHours? (agency), email, password (≥8, 1 number), acceptTerms: true }` | `201 { userId, phoneMasked }` + session cookie. Sends WhatsApp OTP and email-verify link. | `409 {errors:{email}}` email taken · `409 {errors:{phone}}` phone taken · `422` | /signup/details |
| `POST /api/auth/verify-phone` | `{ otp: '123456' }` (phone comes from session) | `200 { phoneVerified: true }` | `422 {errors:{otp:'That code didn\'t match.'}}` · `410` expired · `429` after 5 attempts | /signup/verify |
| `POST /api/auth/resend-otp` | — | `200 { retryAfterSec: 30 }` | `429` | /signup/verify |
| `POST /api/auth/login` | `{ email, password, remember: boolean }` | `200 Me` + cookie | `401 "That email and password do not match."` · `423 { lockedUntil }` after 10 fails · `403 { requiresPhoneVerification: true }` (cookie still set, OTP re-sent) | /login |
| `POST /api/auth/logout` | — | `204` | — | account menu |
| `POST /api/auth/forgot-password` | `{ email }` | `200` always | `429` | /forgot-password |
| `POST /api/auth/reset-password` | `{ token, password }` | `200` | `410` expired/used · `422` | /reset-password |
| `POST /api/auth/verify-email` | `{ token }` | `200 { emailVerified: true }` | `410` | /verify-email |
| `GET /api/me` **NEW** | — | `200 Me` | `401` | app layout (rail, header, badges, guards) |
| `PATCH /api/me` **NEW** | `{ displayName?, contactPerson?, email?, phone? }` | `200 Me` | `409`, `422`. Changing email → new verify mail. Changing phone → `phoneVerified=false` + OTP. | /settings#profile |
| `PATCH /api/me/password` **NEW** | `{ currentPassword, newPassword }` | `204`, other sessions revoked | `422 {errors:{currentPassword}}` | /settings#password |
| `GET /api/me/notification-settings` **NEW** | — | `{ newLeadWhatsapp, dailySummary, listingUpdates, emailCopies, packageEnding }` booleans | — | /settings#notifications |
| `PATCH /api/me/notification-settings` **NEW** | any subset of the 5 booleans | same | — | toggles save instantly |
| `DELETE /api/me` **NEW** | `{ password }` | `204`, status DELETED, sessions revoked | `409 "You have an active package."` | /settings#account |

### Dashboard

| `GET /api/dashboard/summary` **NEW** | — | see below | /dashboard |
|---|---|---|---|

```ts
type DashboardSummary = {
  activeOrders: { id: string; listingId: string; listingTitle: string; localityName: string; planName: string;
                  leadCount: number; deliveredCount: number; windowStartsAt: string; windowEndsAt: string;
                  daysLeft: number; dayOfWindow: number; expectedByToday: number }[];   // expectedByToday = round(leadCount × dayOfWindow / deliveryDays)
  totals: { delivered: number; bought: number; expectedByToday: number; projectedEndDate: string | null };
  today: number;                     // leads delivered today (Asia/Karachi)
  thisWeek: { days: { date: string; label: 'Mon'|'Tue'|'Wed'|'Thu'|'Fri'|'Sat'|'Sun'; count: number }[]; total: number };
  pipeline: { new: number; contacted: number; viewing: number; won: number; lost: number };
  reportsUnderCheck: number;
  waiting: { count: number; oldestAt: string | null; items: LeadListItem[] };   // stage NEW, max 3, oldest first
  followUpsToday: { leadId: string; buyerName: string; listingTitle: string; at: string; kind: 'CALL'|'VISIT' }[];
};
```
The hero marker position = `totals.expectedByToday / totals.bought`. Pace text: if `delivered ≥ expectedByToday` → "On pace for all {bought} by {projectedEndDate}", else "Behind pace. Anything we miss comes back as cashback."
`followUpAt` + a `followUpKind` (CALL | VISIT) are set from the lead page (PATCH `/api/leads/[id]` accepts `followUpKind`).

### Leads (`src/server/modules/leads`)

| Method & path | Query / body | 2xx data | Errors | Used by |
|---|---|---|---|---|
| `GET /api/leads` **NEW** | `stage=new|contacted|viewing|won|lost|reported`, `listing=<id>`, `q` (name or phone digits), `page`, `pageSize` | `{ items: LeadListItem[], total, page, pageSize, counts: { all, new, contacted, viewing, won, lost, reported } }` sorted `deliveredAt desc` | — | /leads, /dashboard |
| `GET /api/leads/[id]` **NEW** | — | `LeadListItem & { note, followUpAt, order: { id, planName, deliveredCount, leadCount } | null, conversation: { direction: 'OUT'|'IN', body, at }[], activity: { at, text }[], report: { status: ReportStatus, reason, details } | null, reportableUntil: string }` | `404` | /leads/[id] |
| `PATCH /api/leads/[id]` **NEW** | `{ customerStage?, note? (≤2000), followUpAt? (ISO or null), followUpKind? ('CALL'|'VISIT') }` | updated lead | `409` if REPORTED (stage locked while under check) | status radios (instant), notes (autosave 800 ms), follow-up picker |
| `POST /api/leads/[id]/report` **NEW** | `{ reason: ReportReason, details?: string (≤500) }` | `201 { report: { status: 'OPEN' } }`; lead.status → REPORTED | `409` already reported · `422` past `reportableUntil` (7 days after `deliveredAt`) | report modal |
| `GET /api/leads/export.csv` **NEW** | same filters as `GET /api/leads` | `text/csv` (Name, Phone, Listing, Said, Budget, Timeline, Stage, Received) | — | Export CSV |

`conversation` = `Message` rows for the lead's contact + listing campaign (OUT = our WhatsApp, IN = their reply), oldest first. `said` = last IN body; for `CAMPAIGN_FORM` = "Filled in the property form".

### Listings (`src/server/modules/listings`)

| Method & path | Query / body | 2xx data | Errors | Used by |
|---|---|---|---|---|
| `GET /api/listings/mine` (replaces `/api/listings/seller`) | `status=live|review|info|rejected|draft|paused|sold`, `page`, `pageSize` | `{ items: ListingCard[], total, counts: { all, live, review, info, rejected, draft, paused, sold } }` | — | /listings, /dashboard, /packages/buy |
| `POST /api/listings` | `{ category }` (rest optional) | `201 { id }` status DRAFT, source SELF_POSTED for owners, AGENCY_POSTED for agents and agencies | `422` | /listings/new |
| `GET /api/listings/[id]` | — | `ListingCard & { description, bedrooms, bathrooms, addressText, amenities, images: { id, url, position }[], documents: { id, kind, fileName, uploadedAt }[], quality: { checks: QualityCheck[], passed, total }, benchmark: { minPkr, maxPkr, sampleSize } | null, reviews: { decision, note, createdAt }[], timeline: { status, at }[] }` | `404` | edit form, status page |
| `PATCH /api/listings/[id]` | any editable field: `title, category, sizeValue, sizeUnit, bedrooms, bathrooms, pricePkr, regionId, localityId, addressText, description, amenities`, and for agencies `ownerName` | updated listing + fresh `quality` | `409` if UNDER_REVIEW or SOLD · `422` | autosave |
| `POST /api/listings/[id]/submit` | — | `200` status → UNDER_REVIEW | `422 { errors: { checks: QualityCheck[] } }` when any check fails | Submit for review |
| `POST /api/listings/[id]/images` (replaces `/api/listings/upload-image`) | `multipart/form-data` field `file` (jpg/png/webp, ≤8 MB) | `201 { image: { id, url, position } }` (Cloudinary) | `413`, `415` | photo uploader |
| `DELETE /api/listings/[id]/images/[imageId]` | — | `204` | — | photo ✕ |
| `PATCH /api/listings/[id]/images/order` | `{ ids: string[] }` | `204` | — | drag to reorder |
| `POST /api/listings/[id]/documents` **NEW** | multipart `file` (pdf/jpg/png ≤10 MB), `kind: 'REGISTRY'|'TRANSFER_LETTER'|'ALLOTMENT_LETTER'` | `201 { document }` | `413`, `415` | ownership document |
| `POST /api/listings/[id]/pause` | — | `200` status PAUSED | `409` | listing menu |
| `POST /api/listings/[id]/resume` **NEW** | — | `200` status APPROVED | `409` | listing menu |
| `POST /api/listings/[id]/mark-sold` **NEW** | — | `200` status SOLD; active order ends, cashback computed | `409` | listing menu (confirm dialog) |
| `GET /api/localities` **NEW** | `region=islamabad|rawalpindi`, `q` | `{ items: { id, name, slug, parentName }[] }` (max 20) | — | Area and block combobox |

Quality checks come from the active `LeadCriteria.rules`. The six the UI shows today (keys are fixed): `basics` (type, size, location), `price`, `description` (≥ 40 chars), `photos` (≥ 5), `ownership_doc`, `whatsapp` (phone verified). The UI renders whatever `checks` the API returns, in order.

### Packages, orders, payments (`src/server/modules/orders`)

| Method & path | Body | 2xx data | Errors | Used by |
|---|---|---|---|---|
| `GET /api/package-plans` **NEW** | — | `{ items: { id, name, leadCount, pricePkr, pricePerLeadPkr, deliveryDays }[] }` active, by `sortOrder` | — | /packages/buy |
| `GET /api/orders` **NEW** | `scope=active|past` | `{ items: OrderCard[], totals: { activeOrders, delivered, bought, cashbackPaidLeads } }` | — | /packages |
| `POST /api/orders` **NEW** | `{ listingId, packagePlanId }` | `201 { orderId }` status PENDING_PAYMENT, price snapshotted | `409` listing not APPROVED · `409` already has a PENDING_PAYMENT order (return its id in `errors.orderId`) | /packages/buy |
| `GET /api/orders/[id]` **NEW** | — | `OrderCard & { payments: { status, provider, createdAt }[], startsAt: string }` | `404` | checkout, return page |
| `POST /api/orders/[id]/pay` **NEW** | `{ method: 'CARD'|'JAZZCASH'|'EASYPAISA'|'BANK_TRANSFER' }` | `{ redirectUrl }` or, for BANK_TRANSFER, `{ instructions: { bank, accountTitle, iban, reference } }` | `409` not pending | Pay button |
| `POST /api/payments/webhook/[provider]` **NEW** | provider payload (verify signature) | `200` | `400` bad signature | provider only |

Order rules (decided):
1. One order per listing per window. If the listing already has an ACTIVE order, the new paid order starts when the current one ends (`windowStartsAt = current.windowEndsAt`). The Buy page says "starts 6 Dec".
2. On payment success: `Payment.status = SUCCEEDED`, `Order.status = ACTIVE`, window = `deliveryDays` (60).
3. At window end: `deliveredCount < leadCount` → `Cashback { undeliveredCount, amountPkr = undeliveredCount × pricePerLeadPkr }`, order EXPIRED; else COMPLETED.
4. Upheld lead report → that lead stops counting (`countsTowardOrder = false`, `deliveredCount - 1`).
5. Listing marked SOLD → active order ends now, same cashback rule.

### Visits (`src/server/modules/visits`)

| Method & path | Body / query | 2xx data | Used by |
|---|---|---|---|
| `PATCH /api/visits/[id]` | `{ status: 'CONFIRMED'|'CANCELLED' }` | `200 { status }`; `404` not your listing, `409` the day has passed | /visits |

### Notifications

| Method & path | Body / query | 2xx data | Used by |
|---|---|---|---|
| `GET /api/notifications` **NEW** | `type=lead|listing|package`, `cursor` | `{ items: { id, type, title, body, href, createdAt, readAt }[], nextCursor, unread }` | /notifications |
| `POST /api/notifications/read-all` **NEW** | — | `204` | Mark all as read |
| `PATCH /api/notifications/[id]` **NEW** | `{ read: true }` | `204` | clicking an item (then navigate to `href`) |

`Notification.type` values and their `href`: `LEAD_DELIVERED → /leads/<id>` · `LISTING_IN_REVIEW`, `LISTING_APPROVED`, `LISTING_NEEDS_INFO`, `LISTING_REJECTED → /listings/<id>` · `ORDER_STARTED`, `ORDER_ENDING` (3 days before), `ORDER_ENDED`, `CASHBACK_PAID → /packages` · `REPORT_DECIDED → /leads/<id>` · `VISIT_REQUESTED → /visits`. `title`/`body` are rendered by the backend in plain English (same copy as `screens/ag-notifications.html`).

### Assistant (Ghar)

| `POST /api/assistant/chat` **NEW, phase 2** | `{ message, page: '<pathname>' }` | `{ reply: string, links?: { label, href }[] }` | the chat panel |
|---|---|---|---|

Until it exists, the UI uses the canned FAQ in COMPONENTS.md → Ghar.

## 4. Backend gaps found while mapping the screens

These screens need data the schema doesn't hold yet. The backend chat must add them (names are proposals):

1. **Ownership document** → `ListingDocument { id, listingId, kind, cloudinaryId, fileName, uploadedAt }`.
2. **Notification preferences** → JSONB column `CustomerProfile.notificationPrefs` with the 5 booleans (defaults: all true except `emailCopies`).
3. **Listing quality score** → stored per listing (`ListingScore` is for portal listings). Either reuse with `listingId` or add `Listing.qualityScore Int?`.
4. **Status timeline** → derive from `ListingReview` + `AuditLog`, or add `ListingStatusEvent { listingId, status, at }`.
5. **Report reason** → keep `LeadReport.reason` as string but validate against the 6 values above.
6. **Remember me** → `Session.expiresAt` 30 days vs 12 hours.
7. **Follow-ups** → `Lead.followUpAt DateTime?`, `Lead.followUpKind` enum CALL | VISIT, `Lead.note Text?` (if not already on the model).
8. **Agency's owner name** → `Listing.ownerName String?` (agencies list on behalf of an owner; only admins see it).
9. **Dashboard aggregates** → computed per request from Lead/Order (index `Lead(customerId, deliveredAt)`, `Lead(customerId, customerStage)`).
