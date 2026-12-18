import "server-only";
import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import { applyGrants, can, defaultGrants, isCustomerKind, KIND_LABEL, normalizeGrants, permissionRows, type Grants, type PanelKind } from "@/lib/access/modules";
import { pageWindow, shortRef, type ListParams, type ListResult, type RecordDetails, type Row, type StatSet } from "@/lib/admin/resource";
import { formatDay, maskPhone } from "@/lib/format";
import { siteUrl } from "@/lib/sites";
import { orderFor } from "@/lib/sort";
import { bumpPermVersion } from "@/server/access";
import { hashPassword } from "@/server/auth/password";
import { revokeAllSessions } from "@/server/auth/session";
import { newTotpSecret } from "@/server/auth/totp";
import { STAFF_TWO_FACTOR } from "@/server/auth/two-factor";
import { revealPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { officeColumns } from "@/server/modules/account/office";
import { eraseAccount } from "@/server/modules/account/service";
import { badInput, conflict, forbidden, notFound } from "@/server/http/errors";
import { sendAccountApprovedEmail } from "@/server/integrations/email";
import { audit } from "@/server/modules/audit/service";
import { notify } from "@/server/modules/auth/delivery";
import { hasActivePackage } from "@/server/modules/orders/service";
import { days, filterWhere, has, oneOf, refSearch, when, yesNo, type FilterMap } from "./filters";
import type { AdminActor } from "./guard";
import { onOff, startOfMonth, tabCounts, weekAgo, yesNoPill } from "./lists";
import { setSuspended } from "./service";
import { isPlaceholderEmail } from "@/server/modules/prospects/account";

/**
 * Users (DR-47, DR-48): every panel account in one list. Staff, owners, agents and agencies are
 * added, edited, approved, blocked, deleted and given permissions here. The super admin is invisible: not listed, not counted, and "not found" to every action.
 */

const KINDS = ["STAFF", "OWNER", "AGENT", "AGENCY"] as const satisfies readonly PanelKind[];

const countedListings = { archivedAt: null, status: { not: "DRAFT" } } satisfies Prisma.ListingWhereInput;

const visible = { kind: { in: [...KINDS] }, isSuperAdmin: false, status: { not: "DELETED" } } satisfies Prisma.UserWhereInput;

const TAB_STATUS = { active: "ACTIVE", waiting: "PENDING_APPROVAL", disabled: "SUSPENDED" } as const;
const TABS = ["all", "active", "waiting", "disabled"] as const;

const FILTERS: FilterMap<Prisma.UserWhereInput> = {
  type: (v) => when(oneOf(v, KINDS), (kind) => ({ kind })),
  city: (v) => ({ customer: { region: { slug: v } } }),
  source: (v) => when(oneOf(v, ["WEBSITE", "ADMIN"]), (source) => ({ source })),
  email: (v) => yesNo<Prisma.UserWhereInput>(v, { emailVerifiedAt: { not: null } }, { emailVerifiedAt: null }),
  whatsapp: (v) => yesNo<Prisma.UserWhereInput>(v, { phoneVerifiedAt: { not: null } }, { phoneVerifiedAt: null }),
  hasListings: (v) => yesNo<Prisma.UserWhereInput>(v, { listings: { some: countedListings } }, { listings: { none: countedListings } }),
  joined: (v) => when(days(v), (createdAt) => ({ createdAt })),
  login: (v) => when(days(v), (lastLoginAt) => ({ lastLoginAt })),
};

const where = (p: ListParams, tab: string = p.tab): Prisma.UserWhereInput => ({
  AND: [
    visible,
    Object.hasOwn(TAB_STATUS, tab) ? { status: TAB_STATUS[tab as keyof typeof TAB_STATUS] } : {},
    ...filterWhere(p, FILTERS),
    p.q ? { OR: [{ fullName: has(p.q) }, { email: has(p.q) }, { customer: { displayName: has(p.q) } }, ...refSearch(p.q)] } : {},
  ],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.UserOrderByWithRelationInput> = {
  name: (d) => ({ fullName: d }),
  email: (d) => ({ email: d }),
  type: (d) => ({ kind: d }),
  city: (d) => ({ customer: { region: { name: d } } }),
  source: (d) => ({ source: d }),
  joined: (d) => ({ createdAt: d }),
  last: (d) => ({ lastLoginAt: { sort: d, nulls: "last" } }),
  status: (d) => ({ status: d }),
};

const shownName = (u: { kind: string; fullName: string; email: string; customer: { displayName: string } | null }) => (u.kind === "AGENCY" ? u.customer?.displayName : null) || u.fullName || u.email;

/** `actor` marks your own row, which you can't block or delete; exports leave it out. */
export async function listUsers(p: ListParams, take?: number, actor?: Pick<AdminActor, "id">): Promise<ListResult> {
  const [rows, total, counts] = await Promise.all([
    prisma.user.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { createdAt: "desc" }, { id: "asc" }),
      ...pageWindow(p, take),
      select: {
        id: true,
        email: true,
        fullName: true,
        kind: true,
        source: true,
        status: true,
        phoneEnc: true,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        approvedAt: true,
        createdAt: true,
        lastLoginAt: true,
        customer: { select: { displayName: true, officeAddress: true, officePhoneEnc: true, officeHours: true, region: { select: { name: true } } } },
        _count: { select: { listings: { where: countedListings }, leads: { where: { archivedAt: null } } } },
      },
    }),
    prisma.user.count({ where: where(p) }),
    tabCounts(TABS, (t) => prisma.user.count({ where: where(p, t) })),
  ]);
  return {
    total,
    counts,
    rows: rows.map((u): Row => {
      const kind = u.kind as PanelKind;
      const name = shownName(u);
      const me = u.id === actor?.id;
      const off = u.status === "SUSPENDED";
      const waiting = u.status === "PENDING_APPROVAL";
      const phone = revealPhone(u.phoneEnc);
      return {
        id: u.id,
        cells: {
          id: shortRef("US", u.id),
          name: me ? `${u.fullName} (you)` : u.fullName || null,
          // accounts made from a seller's number (DR-59) have a placeholder until they're claimed
          email: isPlaceholderEmail(u.email) ? null : u.email,
          type: { label: KIND_LABEL[kind], tone: kind === "STAFF" ? "info" : kind === "OWNER" ? "neutral" : "acc" },
          phone: phone ? maskPhone(phone) : null,
          agency: kind === "AGENCY" ? (u.customer?.displayName ?? null) : null,
          city: u.customer?.region?.name ?? null,
          listings: isCustomerKind(kind) ? u._count.listings : null,
          leads: isCustomerKind(kind) ? u._count.leads : null,
          source: u.source === "ADMIN" ? { label: "Admin", tone: "info" } : { label: "Website", tone: "neutral" },
          joined: formatDay(u.createdAt),
          last: formatDay(u.lastLoginAt) ?? "Never",
          emailOk: yesNoPill(!!u.emailVerifiedAt),
          phoneOk: yesNoPill(!!u.phoneVerifiedAt),
          approved: formatDay(u.approvedAt),
          status: off ? { label: "Blocked", tone: "warn" } : waiting ? { label: "Waiting for approval", tone: "info" } : { label: "Active", tone: "ok" },
        },
        meta: { name },
        locked: me,
        action: waiting ? {} : null,
        toggle: me || waiting ? undefined : { on: !off, confirm: { title: `Block ${name}?`, text: "They are signed out and can't log in until you set them to Active again. Nothing is deleted.", label: "Block" } },
        values: {
          kind,
          name: u.fullName,
          email: u.email,
          agencyName: u.customer?.displayName ?? "",
          officeAddress: u.customer?.officeAddress ?? "",
          officePhone: revealPhone(u.customer?.officePhoneEnc) ?? "",
          officeHours: u.customer?.officeHours ?? "",
        },
      };
    }),
  };
}

export async function userStats(): Promise<StatSet> {
  const n = (w: Prisma.UserWhereInput) => prisma.user.count({ where: { AND: [visible, w] } });
  const [all, owners, agents, agencies, staff, active, blocked, waiting, month, week, noEmail, noPhone] = await Promise.all([
    n({}),
    n({ kind: "OWNER" }),
    n({ kind: "AGENT" }),
    n({ kind: "AGENCY" }),
    n({ kind: "STAFF" }),
    n({ status: "ACTIVE" }),
    n({ status: "SUSPENDED" }),
    n({ status: "PENDING_APPROVAL" }),
    n({ createdAt: { gte: startOfMonth() } }),
    n({ lastLoginAt: { gte: weekAgo() } }),
    n({ emailVerifiedAt: null }),
    n({ phoneVerifiedAt: null, kind: { not: "STAFF" } }),
  ]);
  return {
    total: { label: "Total users", value: all, icon: "people" },
    types: [
      { label: "Owners", value: owners, icon: "user" },
      { label: "Agents", value: agents, icon: "user", tone: "acc" },
      { label: "Agencies", value: agencies, icon: "bank", tone: "acc" },
      { label: "Staff", value: staff, icon: "shield", tone: "info" },
    ],
    ends: onOff(active, blocked),
    more: [
      { label: "Waiting for approval", value: waiting, icon: "clock", tone: "info" },
      { label: "Joined this month", value: month, icon: "cal" },
      { label: "Logged in this week", value: week, icon: "key" },
      { label: "Email not confirmed", value: noEmail, icon: "mail" },
      { label: "WhatsApp not confirmed", value: noPhone, icon: "phone" },
    ],
  };
}

/** A user this screen may touch, or 404. */
async function target(db: Prisma.TransactionClient, id: string) {
  const u = await db.user.findFirst({ where: { id, ...visible }, include: { customer: true, permissions: { select: { module: true, actions: true } } } });
  if (!u) throw notFound("We couldn't find that user.");
  return { ...u, kind: u.kind as PanelKind };
}

const grantsOf = (u: { permissions: { module: string; actions: string[] }[] }): Grants => normalizeGrants(Object.fromEntries(u.permissions.map((r) => [r.module, r.actions])));

// ---------------------------------------------------------------- details

/** What staff check before approving an account, besides the columns. */
export async function userDetails(id: string): Promise<RecordDetails> {
  const u = await target(prisma, id);
  const lines: [string, string | null | undefined][] = [
    ["Full WhatsApp number", revealPhone(u.phoneEnc)],
    ...(u.kind === "AGENCY"
      ? ([
          ["Office address", u.customer?.officeAddress],
          ["Office phone", revealPhone(u.customer?.officePhoneEnc)],
          ["Office hours", u.customer?.officeHours],
        ] as [string, string | null | undefined][])
      : []),
    ...(u.suspendedReason ? ([["Why it's blocked", u.suspendedReason]] as [string, string][]) : []),
  ];
  return { lines: lines.map(([label, value]) => ({ label, value: value || "Not given" })) };
}

// ---------------------------------------------------------------- create and edit

export type UserInput = { id?: string; kind?: PanelKind; name: string; email?: string; agencyName?: string; officeAddress?: string; officePhone?: string; officeHours?: string };
export type NewLogin = { email: string; password: string; authenticator: string | null; loginUrl: string };

/** An agency needs what the signup form asks of one: its name, office address and office phone. */
function needAgencyName(kind: PanelKind, input: UserInput) {
  if (kind !== "AGENCY") return;
  const missing = {
    ...(input.agencyName ? {} : { agencyName: "Agency name is needed" }),
    ...(input.officeAddress ? {} : { officeAddress: "Office address is needed" }),
    ...(input.officePhone ? {} : { officePhone: "Office phone is needed" }),
  };
  if (Object.keys(missing).length) throw badInput(missing);
}

const EMAIL_TAKEN = "Someone already uses this email.";

async function editUser(actor: AdminActor, id: string, input: UserInput): Promise<void> {
  const before = await target(prisma, id);
  const kind = input.kind ?? before.kind;
  const email = input.email?.toLowerCase() || before.email;
  const newEmail = email !== before.email;
  needAgencyName(kind, input);
  if ((kind === "STAFF") !== (before.kind === "STAFF")) throw badInput({ kind: "Staff and customers can't be swapped. Add a new account, or give them permissions instead." });
  if (newEmail && (await prisma.user.findUnique({ where: { email }, select: { id: true } }))) throw conflict(EMAIL_TAKEN, { email: EMAIL_TAKEN });
  const agency = kind === "AGENCY";
  const displayName = agency ? (input.agencyName as string) : input.name;
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id },
      data: {
        fullName: input.name,
        kind,
        email,
        // a customer proves the new address with a code, like any other
        ...(newEmail && kind !== "STAFF" ? { emailVerifiedAt: null } : {}),
        ...(before.customer ? { customer: { update: { displayName, contactPerson: agency ? input.name : null, ...(agency ? officeColumns(input) : {}) } } } : {}),
      },
    });
    await audit(tx, { actorId: actor.id, action: "user.updated", entity: "user", entityId: id, before: { name: shownName(before), email: before.email, kind: before.kind }, after: { name: displayName, email, kind }, summary: `Edited ${displayName}`, ip: actor.ip });
  });
}

async function createUser(actor: AdminActor, input: UserInput): Promise<NewLogin> {
  const { kind } = input;
  const email = input.email?.toLowerCase();
  if (!kind || !email) throw badInput({ ...(kind ? {} : { kind: "Pick a type" }), ...(email ? {} : { email: "Email is needed" }) });
  needAgencyName(kind, input);
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) throw conflict(EMAIL_TAKEN, { email: EMAIL_TAKEN });

  const staff = kind === "STAFF";
  // a new staff account never starts with more than the person creating it holds
  const grants = staff ? applyGrants(actor.grants, {}, defaultGrants(kind)) : defaultGrants(kind);
  const needsApproval = (kind === "AGENT" || kind === "AGENCY") && !can(actor.grants, "users", "approve");
  const password = crypto.randomBytes(12).toString("base64url");
  const totp = staff && STAFF_TWO_FACTOR ? newTotpSecret(email) : null;
  const passwordHash = await hashPassword(password);
  const displayName = kind === "AGENCY" ? (input.agencyName as string) : input.name;
  await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: {
        email,
        fullName: input.name,
        kind,
        source: "ADMIN",
        status: needsApproval ? "PENDING_APPROVAL" : "ACTIVE",
        approvedAt: needsApproval || staff ? null : new Date(),
        passwordHash,
        // customers confirm their own email with a code when they first log in
        emailVerifiedAt: staff ? new Date() : null,
        ...(totp ? { totpSecretEnc: totp.secretEnc, totpEnabledAt: new Date() } : {}),
        permissions: { create: permissionRows(grants) },
        ...(staff ? {} : { customer: { create: { displayName, contactPerson: kind === "AGENCY" ? input.name : null, areas: [], propertyTypes: [], ...(kind === "AGENCY" ? officeColumns(input) : {}) } } }),
      },
    });
    // never the password or the secret in the log
    await audit(tx, { actorId: actor.id, action: "user.created", entity: "user", entityId: u.id, after: { email, kind }, summary: `Added ${displayName} (${KIND_LABEL[kind]})`, ip: actor.ip });
  });
  return { email, password, authenticator: totp?.uri ?? null, loginUrl: siteUrl("panel", staff ? "/admin/login" : "/login") };
}

/** Adds an account (returns its one-time login) or edits one. */
export async function saveUser(actor: AdminActor, input: UserInput): Promise<NewLogin | null> {
  if (!input.id) return createUser(actor, input);
  await editUser(actor, input.id, input);
  return null;
}

// ---------------------------------------------------------------- approve, reject, block, delete

/** Lets a waiting agent or agency in, and tells them by email. */
export async function approveUser(actor: AdminActor, id: string): Promise<string> {
  const u = await target(prisma, id);
  const name = shownName(u);
  await prisma.$transaction(async (tx) => {
    // only a waiting account: two people approving at once is one approval
    const r = await tx.user.updateMany({ where: { id, status: "PENDING_APPROVAL" }, data: { status: "ACTIVE", approvedAt: new Date() } });
    if (!r.count) throw conflict("This account isn't waiting for approval any more.");
    await audit(tx, { actorId: actor.id, action: "user.approved", entity: "user", entityId: id, summary: `Approved ${name}`, ip: actor.ip });
  });
  notify("account approved email", () => sendAccountApprovedEmail(u.email, u.fullName.split(" ")[0] || name, siteUrl("panel", "/login")));
  return name;
}

/** Turns a waiting account down: it is disabled, and enabling it later puts it back on the waiting list. */
export async function rejectUser(actor: AdminActor, id: string, reason: string): Promise<string> {
  const name = shownName(await target(prisma, id));
  await prisma.$transaction(async (tx) => {
    const r = await tx.user.updateMany({ where: { id, status: "PENDING_APPROVAL" }, data: { status: "SUSPENDED", suspendedAt: new Date(), suspendedReason: reason } });
    if (!r.count) throw conflict("This account isn't waiting for approval any more.");
    await audit(tx, { actorId: actor.id, action: "user.rejected", entity: "user", entityId: id, after: { reason }, summary: `Rejected ${name}`, ip: actor.ip });
  });
  await revokeAllSessions(id, "suspended");
  return name;
}

/** Active or Blocked. Waiting accounts are approved or rejected instead. */
export async function setUsersActive(actor: AdminActor, ids: string[], on: boolean): Promise<number> {
  if (ids.includes(actor.id)) throw forbidden("You can't block yourself.");
  const rows = await prisma.user.findMany({ where: { ...visible, id: { in: ids }, status: on ? "SUSPENDED" : "ACTIVE" }, select: { id: true } });
  for (const u of rows) await setSuspended(actor, u.id, !on);
  return rows.length;
}

/** Removes accounts for good (the same way a customer deletes their own): personal details go, orders and leads stay. */
export async function deleteUsers(actor: AdminActor, ids: string[]): Promise<number> {
  if (ids.includes(actor.id)) throw forbidden("You can't delete yourself.");
  const rows = await prisma.user.findMany({ where: { ...visible, id: { in: ids } }, include: { customer: { select: { displayName: true } } } });
  // all or nothing: say who is in the way before anyone is removed
  for (const u of rows) if (await hasActivePackage(u.id)) throw conflict(`${shownName(u)} has an active package. Block them instead.`);
  for (const u of rows) {
    await eraseAccount(u.id);
    await audit(prisma, { actorId: actor.id, action: "user.deleted", entity: "user", entityId: u.id, summary: `Deleted ${shownName(u)} (${KIND_LABEL[u.kind as PanelKind]})`, ip: actor.ip });
  }
  return rows.length;
}

// ---------------------------------------------------------------- permissions

export type UserPermissions = { id: string; name: string; email: string; kind: PanelKind; grants: Grants; /** What the person editing holds: only these can be switched. */ mine: Grants };

export async function userPermissions(actor: AdminActor, id: string): Promise<UserPermissions> {
  const u = await target(prisma, id);
  return { id, name: shownName(u), email: u.email, kind: u.kind, grants: grantsOf(u), mine: actor.grants };
}

/** Saves a user's module and action switches; they apply from that user's next request. */
export async function saveUserPermissions(actor: AdminActor, id: string, input: Readonly<Record<string, readonly string[]>>): Promise<string> {
  if (id === actor.id) throw forbidden("You can't change your own permissions.");
  return prisma.$transaction(async (tx) => {
    const u = await target(tx, id);
    const before = grantsOf(u);
    // any action for any account (DR-53), but never more than the person saving holds
    const after = normalizeGrants(applyGrants(actor.grants, before, normalizeGrants(input)) as Record<string, readonly string[]>);
    await tx.userPermission.deleteMany({ where: { userId: id } });
    await tx.userPermission.createMany({ data: permissionRows(after).map((r) => ({ userId: id, ...r })) });
    await bumpPermVersion(tx, id);
    const name = shownName(u);
    await audit(tx, { actorId: actor.id, action: "user.permissions", entity: "user", entityId: id, before: JSON.parse(JSON.stringify(before)), after: JSON.parse(JSON.stringify(after)), summary: `Changed permissions of ${name}`, ip: actor.ip });
    return name;
  });
}

/** For the numbers per filter. */
export const countUsers = (p: ListParams) => prisma.user.count({ where: where(p) });

/** The edit page's values; null for an account that can't be edited here (your own). */
export async function userForm(id: string, viewer: { id: string }): Promise<Record<string, string> | null> {
  if (id === viewer.id) return null;
  const u = await prisma.user.findFirst({ where: { id, ...visible }, include: { customer: true } });
  if (!u) return null;
  return {
    kind: u.kind,
    name: u.fullName,
    // accounts made from a seller's number (DR-59) have a placeholder until they're claimed
    email: isPlaceholderEmail(u.email) ? "" : u.email,
    agencyName: u.customer?.displayName ?? "",
    officeAddress: u.customer?.officeAddress ?? "",
    officePhone: revealPhone(u.customer?.officePhoneEnc) ?? "",
    officeHours: u.customer?.officeHours ?? "",
  };
}
