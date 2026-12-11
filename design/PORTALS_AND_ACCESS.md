# LEADS — Portals, Panel and Access Control

Source of truth for the site split and access control.

It is the source of truth for:
- how LEADS is split into sites
- who logs in where
- how permissions work

It **replaces** the older split in `ROUTES.md` and the brief, where the customer app (`(app)`) and the admin console (`(admin)`) were two separate products. Update `ROUTES.md`, `API.md` and `SCREENS.md` to match in the same PR.


## Owner decisions (11 Dec 2026), these override the sections below

- **Permissions are per user, like the TurkRealtors panel** (replaces §3.1–3.2 roles). Each panel user has their own grants per module: an on/off switch for the module, then actions (view, view all, create, update, delete, approve, publish, run, send, export, manage permissions). `view all` is the scope; without it a user sees only their own rows. The user type sets the defaults when the account is created; admins change them from the key icon on the Users list. Owners, agents and agencies can never hold `view all` or staff-only modules.
- **User types:** Admin (staff), Owner, Agent, Agency. Agent is a solo dealer. Agency is an office account with agency name, address, phone and office hours, shown at the bottom of its form. No sub-users or teams.
- **Super admin is hidden:** seeded from env, never listed or counted in Users, can't be edited or disabled from the panel.
- **Approval:** agents and agencies start as pending; an admin approves them after checking their details.
- **Phone:** panel users verify their WhatsApp number before using the panel. 2FA (TOTP) stays for staff only.
- **Queued:** the properties explorer, send queue and buyers modules get designed but are built after the core panel.

---

## 0. Read this first: TurkRealtors manuals are a reference, not a spec

Soban is attaching the TurkRealtors user manuals (customer site + admin panel). Use them **only** to understand three things:
1. How a public site and a separate panel live on different links and hand users between them.
2. How the panel shows or hides screens based on permissions.
3. The UX of the role editor and user management screens: permission matrix, assigning a role, disabling a user.

**Do not copy TurkRealtors concepts into LEADS.** TurkRealtors is a Turkish property agency. LEADS is a Pakistani B2B lead-selling platform with market intelligence. Specifically, do NOT bring over:
- TurkRealtors modules: Projects, Hotels, Services, Blogs, multi-office/franchise, commissions, currency switching, EN/TR language
- TurkRealtors role names, permission names or their agent/office hierarchy
- any team or CRM pipeline (Jira-style boards, sales teams, team leads). That is out of scope for LEADS.
- Turkish fields (tapu, m², Alanya…) and TurkRealtors colours or branding

Wherever the manuals and this file disagree, **this file wins**. Wherever this file is silent, **ask Soban**. Don't fill the gap from TurkRealtors.

---

## 1. Three sites, one codebase

| Site | Domain | Who | What |
|---|---|---|---|
| **Buyer site** | `leads.pk` | Public visitors and buyer accounts | Browse checked listings, search + map, property page, save, book a visit, contact the seller (phone OTP first), About, Contact/complaints. Spec: `design/buyer/DESIGN_GUIDE.md`. |
| **Seller promo** | `sell.leads.pk` | Property owners and agents who might sign up | The existing seller landing (today's `/`), SEO area pages (today's `/sell/[city]/[area]`), how LEADS works, lead packages and pricing, sign up / log in buttons that go to the panel. **No dashboard here.** |
| **Panel** | `app.leads.pk` | LEADS admin + staff, owners, agents | One panel for everyone. Each user sees only the screens and data their role allows. This merges the old customer app and the admin console. |

Dev hosts: `leads.localhost:3000`, `sell.localhost:3000`, `app.localhost:3000`. Browsers resolve `*.localhost` on their own. All three come from env, never hardcoded:
- `NEXT_PUBLIC_BUYER_URL`
- `NEXT_PUBLIC_SELL_URL`
- `NEXT_PUBLIC_PANEL_URL`

### 1.1 How to split it in Next.js 16

Keep **one** Next.js app (`leads-app`) and route by host in `proxy.ts`:
- `leads.*` → rewrite to `app/(buyer)/…`
- `sell.*` → rewrite to `app/(sell)/…`. Move today's `(marketing)` here.
- `app.*` → rewrite to `app/(panel)/…`. Merge today's `(app)` and `(admin)` here. `(auth)` pages for the panel live under it as well.
- `/api/*` is shared. Each handler checks the session type and permission (§3), never the host alone.
- A request to a route group on the wrong host returns 404. For example, `leads.pk/dashboard` must not render the panel.

Reasons for one app and not three:
- one Prisma client, one auth library and one component kit (`src/components/ui`)
- no code duplicated between sites
- still separable later if traffic needs it

Keep features in `src/features/<feature>/` (server actions, queries, zod schemas, UI). Route files stay thin.

---

## 2. Who logs in where

| Account type | Signs up / logs in on | Session cookie | Can reach |
|---|---|---|---|
| **Buyer** | `leads.pk` (phone + WhatsApp OTP, name optional) | `leads_b`, host-only on the buyer domain | Buyer site only |
| **Owner** (seller) | `app.leads.pk` (reached from `sell.leads.pk`) | `leads_p`, host-only on the panel domain | Panel, own data only |
| **Agent** (solo affiliate) | `app.leads.pk` | `leads_p` | Panel, own data only |
| **LEADS staff** | `app.leads.pk`. Created by admin, **no public signup** | `leads_p` | Panel, whatever their role allows |
| **Super admin** | `app.leads.pk`. Created by seed / `admin:create` script | `leads_p` | Everything, can't be locked out |

Rules:
- Cookies are **host-only** (no `Domain=.leads.pk`), so a buyer session never works on the panel and vice versa. Cookies are `HttpOnly`, `Secure`, `SameSite=Lax`.
- The JWT carries `aud: "buyer"` or `aud: "panel"`. Every API handler rejects the wrong audience.
- One `User` table with a `kind` field: `BUYER | OWNER | AGENT | STAFF`. One person can hold a buyer account and a panel account with the same phone, as **two separate users**. Don't merge them.
- Panel users must verify their phone (WhatsApp OTP) before using the panel. Email verification stays as it is today.
- Staff accounts are created by admin with a one-time "set your password" link (existing `PASSWORD_RESET` token flow). Staff must turn on 2FA if `settings.requireStaff2FA` is on (optional v1; ask).

### 2.1 Agent (what it means in LEADS)
- An agent is a **solo property dealer** who works with LEADS as an **affiliate**. It may be a freelancer, or one person from an agency working on their own.
- **No agency accounts and no agency teams** in v1. An agent cannot add sub-users. There is no sales module.
- In the panel an agent is like an owner, except that an agent can list **many** properties on behalf of owners. It fills `Listing.ownerName`, which is visible to staff only.
- **Ask Soban before building either of these:**
  - (a) Does an agent need admin approval before going live, or is it instant like an owner?
  - (b) Is there any affiliate earning or commission screen?
  - Until he answers: agents sign up with status `PENDING_APPROVAL`, an admin approves them in **Users**, and there is no earnings screen.

---

## 3. Permission model (RBAC set only by the LEADS admin)

**Only LEADS admins (users with `users.roles` edit rights) create roles and assign them.** Owners and agents can't change any permission, not even their own.

### 3.1 Shape
- **Module:** a screen or area of the panel (list in §4).
- **Action** per module: `view`, `create`, `edit`, `delete`, plus extras where the module needs them: `approve`, `export`, `run`, `send`.
- **Scope** per module: `own` (rows the user owns) or `all` (every row). Owners and agents can only ever get `own`. The server enforces this cap even if a role says `all`.
- **Role:** a named set of `{module, actions[], scope}`. Users get exactly **one** role. There are no per-user overrides in v1.

### 3.2 Built-in roles (seeded, editable except Super admin)

| Role | For | Notes |
|---|---|---|
| Super admin | Soban / Mamoon | All modules, all actions, scope `all`. Locked: can't be edited, deleted or left with zero holders. |
| Admin | LEADS ops lead | Everything except Super admin management. |
| Reviewer (staff) | Listing review + field checks | Listings: view/edit/approve (all); Buyers, Complaints: view. |
| Campaign operator (staff) | Runs outreach | Market intelligence, Property selection, Campaigns, Send queue, Replies: view/create/run/send (all). |
| Owner | Default for owner signups | Overview, My listings, Packages, Leads, Bad-lead reports (create), Notifications, Profile. All `own`. |
| Agent | Default for agent signups | Same as Owner, plus many listings with an owner name. All `own`. |

Admins can create more roles, e.g. "Owner – trial" with Packages hidden, or "Data viewer".

### 3.3 Enforcement (must hold everywhere)
1. **Server is the gate.** Call `requirePermission(module, action)` at the top of every server action, route handler and panel page loader. Queries go through a scoped repository that adds `where ownerId = session.userId` when the scope is `own`. A hidden button is **not** security.
2. **Navigation is built from permissions.** The rail and mobile tab bar show only modules with `view`, and buttons render only for allowed actions. A user with no `view` on any module lands on a "No access yet" page that tells them to contact LEADS.
3. **Not found, not forbidden.** If a row is outside the user's scope, return 404 (as `ROUTES.md` already says) so its existence doesn't leak. If a module is denied, return 403 for APIs and redirect to `/` in the panel for pages.
4. **Fast checks.**
   - The JWT holds `userId`, `roleId` and `permVersion`.
   - Permissions are loaded from Postgres and cached in Redis by `roleId`.
   - Editing a role bumps `permVersion`. A stale token makes the server re-read permissions on the next request, so changes apply within one request and nobody has to log out.
5. **Audit log.** Every role create/edit/delete, role assignment, user disable/enable and approval writes `AuditLog { actorId, action, target, before, after, at, ip }`. There is an "Audit log" module (view: admin only).
6. **Disable is instant.** A disabled user's next request fails, and the token denylist lives in Redis until the token expires.

### 3.4 Data model (Prisma, one migration)
```
User            + kind (BUYER|OWNER|AGENT|STAFF), roleId?, status (ACTIVE|PENDING_APPROVAL|DISABLED)
Role            id, name, description, isSystem, locked, permVersion, createdAt
RolePermission  roleId, module (enum), actions (enum[]), scope (OWN|ALL)    @@unique([roleId, module])
AuditLog        id, actorId, action, targetType, targetId, before Json?, after Json?, ip, createdAt
```
- The `module` and `action` enums live in one file: `src/lib/access/modules.ts`. Nav, guards and the role editor all read from that file. **Don't** hardcode module names anywhere else.
- Seed the built-in roles in `prisma/seed/roles.ts`.
- Map the old `role` field (`CUSTOMER_SELLER`, `CUSTOMER_AGENCY`, `ADMIN`) in the migration:
  - `CUSTOMER_SELLER` → Owner
  - `CUSTOMER_AGENCY` → Agent
  - `ADMIN` → Super admin

### 3.5 Role editor screen (panel → Users & roles → Roles)
- A matrix with modules as rows and actions as columns (checkboxes), plus a scope select per row.
- Grey out actions that a module doesn't have.
- Show "Used by N users", Duplicate, and Delete (blocked while users hold the role).
- Every list in the panel follows the LEADS list rules: search, filter, sort on every column, and a Sr. No. column.

---

## 4. Panel modules (LEADS system, not TurkRealtors)

Group them in the rail in this order. The default role access comes from §3.2.

| Group | Module key | Screen | Owner/Agent (own) | Staff (all) |
|---|---|---|---|---|
| Home | `overview` | Overview dashboard | Package progress, "waiting for your call", leads this week, listings | Ops overview: new listings to review, campaigns running, send queue health, bad-lead reports |
| Intelligence | `market` | Market intelligence: hot categories and areas, price per marla trends, demand vs supply. Charts filter by city, area, category and time | — | ✓ |
| | `properties` | Scraped properties / data explorer (Zameen, OLX, Graana, Ilaan) | — | ✓ |
| | `selection` | Property selection (pick properties for outreach) | — | ✓ |
| Listings | `listings` | Listings + add/edit + status page; staff get the review queue and field-check notes | ✓ own | ✓ + `approve` |
| Leads | `packages` | Packages, buy, checkout, orders | ✓ own | ✓ view all, refunds/cashback |
| | `leads` | Lead inbox + lead page | ✓ own | ✓ all |
| | `reports` | Bad-lead reports + cashback | ✓ create own | ✓ resolve |
| Outreach | `prospects` | Prospects + consent forms (seller outreach states) | — | ✓ |
| | `campaigns` | Campaigns + stats | — | ✓ `run` |
| | `sendQueue` | WhatsApp send queue (API vs wa.me mode switch lives in Settings) | — | ✓ `send` |
| | `replies` | Reply review (AI-read replies → warm leads) | — | ✓ |
| Buyers | `buyers` | Buyer accounts, saved/visits/inquiries, complaints from the buyer site | — | ✓ |
| Website | `website` | Buyer and promo site content: homepage blocks, About/FAQ, Contact details (WhatsApp, phone, email, office), branding | — | ✓ |
| System | `users` | Users & roles (§3.5), approvals for agents | — | admin only |
| | `settings` | Cities/areas, lead criteria, package plans, WhatsApp mode, AI provider keys | — | admin only |
| | `crawl` | Scraper / crawl health | — | ✓ |
| | `audit` | Audit log | — | admin only |
| Me | `notifications`, `profile` | Notifications, profile, password, phone | ✓ | ✓ |

**Not in LEADS:** agency team management, sales module, CRM/Jira pipeline, Projects/Hotels/Services/Blogs.

Contact details, FAQ text and homepage blocks on the buyer and promo sites come from the `website` module (DB), not from code.

---

## 5. Hand-offs between sites

| From | Action | Goes to |
|---|---|---|
| Buyer site header / footer | "List your property", "Sell with LEADS" | `sell.leads.pk` |
| Seller promo | "Sign up" / "Log in" | `app.leads.pk/signup?type=owner\|agent` / `app.leads.pk/login` |
| Panel | Logo / "View public site" | `leads.pk` |
| Panel listing page | "View on LEADS" (approved only) | `leads.pk/property/<slug>` |
| WhatsApp to buyers | listing link | `leads.pk/property/<slug>` |
| WhatsApp to owners/agents | new lead link | `app.leads.pk/leads/<id>` |

- Redirect `next` params only to the same host (keep today's open-redirect guard).
- Never pass tokens in a URL between sites.

---

## 6. What to deliver (plan first, then code)

Start with a **written plan**. Wait for Soban's OK before writing code. The plan covers:
1. The folder moves: `(marketing)` → `(sell)`, `(app)` + `(admin)` → `(panel)`, the new `(buyer)` group, plus the `proxy.ts` host routing.
2. The Prisma migration (§3.4) and the old-role mapping.
3. The `src/lib/access/` API: `modules.ts`, `requirePermission`, scoped repo helper, nav builder.
4. Which existing screens move where, and what each one needs changed.
5. Updated `ROUTES.md`, `API.md` and `SCREENS.md` (diff summary).

Then build in this order, with one PR per step on branch `portal-split` off `main`:
1. Host routing + cookies/audience split.
2. RBAC data model + seed + guards + permission-built nav.
3. Users & roles screens + audit log.
4. Move the customer and admin screens into the panel behind the guards.
5. Buyer site (`design/buyer/DESIGN_GUIDE.md`).

Check for an existing `admin-dashboard` branch with work-in-progress and ask Soban how to bring it in. Don't rebase or delete it on your own.

**Rules that still apply:**
- Next.js best practices; strict TypeScript; zod at every boundary.
- No hardcoded mock data (dev data only in `prisma/seed`).
- Reuse `src/components/ui`.
- Conventional commits, short.
- Never push to `main`; merge through a PR, no squash.
- Tests:
  - unit tests for `requirePermission` and the scope helper (own vs all, locked Super admin, stale `permVersion`)
  - Playwright tests: owner can't open `/leads/<someone else's id>` (404), a staff user without `campaigns.view` doesn't see Campaigns in the nav and gets 403 from its API, a buyer cookie is rejected by the panel API

## 7. Questions to ask Soban, don't guess

- Agent approval: manual by admin, or instant? (Default until answered: manual.)
- Affiliate earnings or commission screen for agents: needed or not? (Default: no.)
- Staff 2FA required in v1?
- Package plans and prices: from `settings` (DB) only, confirm the plan list.
- Anything in the TurkRealtors manuals you think LEADS needs that isn't in §4: ask first.
