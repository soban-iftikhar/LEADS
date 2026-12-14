import "server-only";
import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import { ALL_GRANTS, applyGrants, can, defaultGrants, isCustomerKind, normalizeGrants, permissionRows, type Grants, type PanelKind } from "@/lib/access/modules";
import { pageWindow, type ListParams, type ListResult, type Row } from "@/lib/admin/resource";
import { formatRelative } from "@/lib/format";
import { siteUrl } from "@/lib/sites";
import { orderFor } from "@/lib/sort";
import { bumpPermVersion } from "@/server/access";
import { hashPassword } from "@/server/auth/password";
import { revokeAllSessions } from "@/server/auth/session";
import { newTotpSecret } from "@/server/auth/totp";
import { STAFF_TWO_FACTOR } from "@/server/auth/two-factor";
import { revealPhone, sealPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { badInput, conflict, forbidden, notFound } from "@/server/http/errors";
import { sendAccountApprovedEmail } from "@/server/integrations/email";
import { audit } from "@/server/modules/audit/service";
import { notify } from "@/server/modules/auth/delivery";
import type { AdminActor } from "./guard";
import { setSuspended } from "./service";

/**
 * Users (DR-47, DR-48): every panel account in one list. Staff, owners, agents and agencies are
 * added, edited, approved, disabled and given permissions here. Accounts are disabled, never
 * deleted. The super admin is invisible: not listed, not counted, and "not found" to every action.
 */

const KINDS = ["STAFF", "OWNER", "AGENT", "AGENCY"] as const satisfies readonly PanelKind[];
export const KIND_LABEL: Record<PanelKind, string> = { STAFF: "Staff", OWNER: "Owner", AGENT: "Agent", AGENCY: "Agency" };

const visible = { kind: { in: [...KINDS] }, isSuperAdmin: false, status: { not: "DELETED" } } satisfies Prisma.UserWhereInput;

const TAB_STATUS = { active: "ACTIVE", waiting: "PENDING_APPROVAL", disabled: "SUSPENDED" } as const;
const TABS = ["all", "active", "waiting", "disabled"] as const;

const where = (p: ListParams, tab: string = p.tab): Prisma.UserWhereInput => {
  const kind = KINDS.find((k) => k.toLowerCase() === p.filter);
  return {
    ...visible,
    ...(Object.hasOwn(TAB_STATUS, tab) ? { status: TAB_STATUS[tab as keyof typeof TAB_STATUS] } : {}),
    ...(kind ? { kind } : {}),
    ...(p.q ? { OR: [{ fullName: { contains: p.q, mode: "insensitive" } }, { email: { contains: p.q, mode: "insensitive" } }, { customer: { displayName: { contains: p.q, mode: "insensitive" } } }] } : {}),
  };
};

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.UserOrderByWithRelationInput> = {
  user: (d) => ({ fullName: d }),
  joined: (d) => ({ createdAt: d }),
  last: (d) => ({ lastLoginAt: { sort: d, nulls: "last" } }),
};

const shownName = (u: { kind: string; fullName: string; email: string; customer: { displayName: string } | null }) => (u.kind === "AGENCY" ? u.customer?.displayName : null) || u.fullName || u.email;

/** `actor` fills in what this person may do with each row; exports leave it out. */
export async function listUsers(p: ListParams, actor?: Pick<AdminActor, "id" | "grants">, take?: number): Promise<ListResult> {
  const [rows, total, ...counts] = await Promise.all([
    prisma.user.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { createdAt: "desc" }, { id: "asc" }),
      ...pageWindow(p.page, take),
      select: {
        id: true,
        email: true,
        fullName: true,
        kind: true,
        status: true,
        createdAt: true,
        lastLoginAt: true,
        customer: { select: { displayName: true, officeAddress: true, officePhoneEnc: true, officeHours: true } },
      },
    }),
    prisma.user.count({ where: where(p) }),
    ...TABS.map((t) => prisma.user.count({ where: where(p, t) })),
  ]);
  const mayUpdate = !!actor && can(actor.grants, "users", "update");
  return {
    total,
    counts: Object.fromEntries(TABS.map((t, i) => [t, counts[i]!])),
    rows: rows.map((u): Row => {
      const kind = u.kind as PanelKind;
      const name = shownName(u);
      const me = u.id === actor?.id;
      const off = u.status === "SUSPENDED";
      const waiting = u.status === "PENDING_APPROVAL";
      return {
        id: u.id,
        cells: {
          user: { a: me ? `${name} (you)` : name, b: kind === "AGENCY" ? `${u.fullName} · ${u.email}` : u.email },
          type: { label: KIND_LABEL[kind], tone: kind === "STAFF" ? "info" : kind === "OWNER" ? "neutral" : "acc" },
          joined: formatRelative(u.createdAt.toISOString()),
          last: u.lastLoginAt ? formatRelative(u.lastLoginAt.toISOString()) : "never",
          status: off ? { label: "Disabled", tone: "warn" } : waiting ? { label: "Waiting for approval", tone: "info" } : { label: "Active", tone: "ok" },
        },
        meta: { name, email: u.email, status: u.status, ...(me ? { me: "1" } : {}) },
        action:
          !mayUpdate || me || waiting
            ? null
            : off
              ? { label: "Enable" }
              : { label: "Disable", confirm: { title: `Disable ${name}?`, text: "They are signed out and can't log in until you enable them again. Nothing is deleted.", label: "Disable" } },
        values: mayUpdate
          ? {
              kind,
              name: u.fullName,
              agencyName: u.customer?.displayName ?? "",
              officeAddress: u.customer?.officeAddress ?? "",
              officePhone: revealPhone(u.customer?.officePhoneEnc) ?? "",
              officeHours: u.customer?.officeHours ?? "",
            }
          : undefined,
      };
    }),
  };
}

export async function userKpis() {
  const [all, waiting, staff, disabled] = await Promise.all([
    prisma.user.count({ where: visible }),
    prisma.user.count({ where: { ...visible, status: "PENDING_APPROVAL" } }),
    prisma.user.count({ where: { ...visible, kind: "STAFF" } }),
    prisma.user.count({ where: { ...visible, status: "SUSPENDED" } }),
  ]);
  return { all, waiting, staff, disabled };
}

/** A user this screen may touch, or 404. */
async function target(db: Prisma.TransactionClient, id: string) {
  const u = await db.user.findFirst({ where: { id, ...visible }, include: { customer: true, permissions: { select: { module: true, actions: true } } } });
  if (!u) throw notFound("We couldn't find that user.");
  return { ...u, kind: u.kind as PanelKind };
}

const grantsOf = (u: { kind: PanelKind; permissions: { module: string; actions: string[] }[] }): Grants => normalizeGrants(u.kind, Object.fromEntries(u.permissions.map((r) => [r.module, r.actions])));

// ---------------------------------------------------------------- details

export type UserDetails = { id: string; name: string; status: string; lines: { label: string; value: string }[]; reason: string | null };

/** Everything staff check before approving an account. */
export async function userDetails(id: string): Promise<UserDetails> {
  const u = await target(prisma, id);
  const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", year: "numeric" });
  const [listings, leads] = isCustomerKind(u.kind)
    ? await Promise.all([prisma.listing.count({ where: { customerId: id, archivedAt: null, status: { not: "DRAFT" } } }), prisma.lead.count({ where: { customerId: id, archivedAt: null } })])
    : [0, 0];
  const phone = revealPhone(u.phoneEnc);
  const lines: [string, string | null | undefined][] = [
    ["Type", KIND_LABEL[u.kind]],
    ["Name", u.fullName],
    ["Email", `${u.email}${u.emailVerifiedAt ? "" : " (not confirmed yet)"}`],
    ["WhatsApp", phone ? `${phone}${u.phoneVerifiedAt ? "" : " (not confirmed yet)"}` : "Not added yet"],
    ["Joined", day.format(u.createdAt)],
    ...(isCustomerKind(u.kind) ? ([["Listings", String(listings)], ["Leads", String(leads)]] as [string, string][]) : []),
    ...(u.kind === "AGENCY"
      ? ([
          ["Agency name", u.customer?.displayName],
          ["Office address", u.customer?.officeAddress],
          ["Office phone", revealPhone(u.customer?.officePhoneEnc)],
          ["Office hours", u.customer?.officeHours],
        ] as [string, string | null | undefined][])
      : []),
  ];
  return { id, name: shownName(u), status: u.status, lines: lines.map(([label, value]) => ({ label, value: value || "Not given" })), reason: u.suspendedReason };
}

// ---------------------------------------------------------------- create and edit

export type UserInput = { id?: string; kind?: PanelKind; name: string; email?: string; agencyName?: string; officeAddress?: string; officePhone?: string; officeHours?: string };
export type NewLogin = { email: string; password: string; authenticator: string | null; loginUrl: string };

const office = (i: UserInput) => ({ officeAddress: i.officeAddress || null, officePhoneEnc: i.officePhone ? sealPhone(i.officePhone) : null, officeHours: i.officeHours || null });

function needAgencyName(kind: PanelKind, input: UserInput) {
  if (kind === "AGENCY" && !input.agencyName) throw badInput({ agencyName: "Agency name is needed" });
}

async function editUser(actor: AdminActor, id: string, input: UserInput): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const u = await target(tx, id);
    needAgencyName(u.kind, input);
    const displayName = u.kind === "AGENCY" ? (input.agencyName as string) : input.name;
    await tx.user.update({
      where: { id },
      data: {
        fullName: input.name,
        ...(isCustomerKind(u.kind) && u.customer ? { customer: { update: { displayName, ...(u.kind === "AGENCY" ? { contactPerson: input.name, ...office(input) } : {}) } } } : {}),
      },
    });
    await audit(tx, { actorId: actor.id, action: "user.updated", entity: "user", entityId: id, before: { name: shownName(u) }, after: { name: displayName }, summary: `Edited ${displayName}`, ip: actor.ip });
  });
}

async function createUser(actor: AdminActor, input: UserInput): Promise<NewLogin> {
  const { kind } = input;
  const email = input.email?.toLowerCase();
  if (!kind || !email) throw badInput({ ...(kind ? {} : { kind: "Pick a type" }), ...(email ? {} : { email: "Email is needed" }) });
  needAgencyName(kind, input);
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) throw conflict("Someone already uses this email.", { email: "Someone already uses this email." });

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
        status: needsApproval ? "PENDING_APPROVAL" : "ACTIVE",
        approvedAt: needsApproval || staff ? null : new Date(),
        passwordHash,
        // customers confirm their own email with a code when they first log in
        emailVerifiedAt: staff ? new Date() : null,
        ...(totp ? { totpSecretEnc: totp.secretEnc, totpEnabledAt: new Date() } : {}),
        permissions: { create: permissionRows(grants) },
        ...(staff ? {} : { customer: { create: { displayName, contactPerson: kind === "AGENCY" ? input.name : null, areas: [], propertyTypes: [], ...(kind === "AGENCY" ? office(input) : {}) } } }),
      },
    });
    // never the password or the secret in the log
    await audit(tx, { actorId: actor.id, action: "user.created", entity: "user", entityId: u.id, after: { email, kind }, summary: `Added ${displayName} (${KIND_LABEL[kind]})`, ip: actor.ip });
  });
  return { email, password, authenticator: totp?.uri ?? null, loginUrl: siteUrl("panel", staff ? "/admin/login" : "/login") };
}

/** Adds an account (returns its one-time login) or edits one. Type and email can't change later. */
export async function saveUser(actor: AdminActor, input: UserInput): Promise<NewLogin | null> {
  if (!input.id) return createUser(actor, input);
  await editUser(actor, input.id, input);
  return null;
}

// ---------------------------------------------------------------- approve, reject, disable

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

/** Disables active users and enables disabled ones. Waiting accounts are approved or rejected instead. */
export async function toggleUsers(actor: AdminActor, ids: string[]): Promise<{ off: number; on: number }> {
  if (ids.includes(actor.id)) throw forbidden("You can't disable yourself.");
  const rows = await prisma.user.findMany({ where: { ...visible, id: { in: ids }, status: { in: ["ACTIVE", "SUSPENDED"] } }, select: { id: true, status: true } });
  let off = 0;
  let on = 0;
  for (const u of rows) {
    const disable = u.status === "ACTIVE";
    await setSuspended(actor, u.id, disable);
    if (disable) off++;
    else on++;
  }
  return { off, on };
}

// ---------------------------------------------------------------- permissions

export type UserPermissions = { id: string; name: string; kind: PanelKind; grants: Grants; /** What the person editing holds: only these can be switched. */ mine: Grants };

export async function userPermissions(actor: AdminActor, id: string): Promise<UserPermissions> {
  const u = await target(prisma, id);
  return { id, name: shownName(u), kind: u.kind, grants: grantsOf(u), mine: ceilingFor(actor, u.kind) };
}

/** Customers are capped by `normalizeGrants`, so any of their switches may be changed; for staff the limit is what the editor holds. */
const ceilingFor = (actor: AdminActor, kind: PanelKind): Grants => (isCustomerKind(kind) ? ALL_GRANTS : actor.grants);

/** Saves a user's module and action switches; they apply from that user's next request. */
export async function saveUserPermissions(actor: AdminActor, id: string, input: Readonly<Record<string, readonly string[]>>): Promise<string> {
  if (id === actor.id) throw forbidden("You can't change your own permissions.");
  return prisma.$transaction(async (tx) => {
    const u = await target(tx, id);
    const before = grantsOf(u);
    const after = normalizeGrants(u.kind, applyGrants(ceilingFor(actor, u.kind), before, normalizeGrants(u.kind, input)) as Record<string, readonly string[]>);
    await tx.userPermission.deleteMany({ where: { userId: id } });
    await tx.userPermission.createMany({ data: permissionRows(after).map((r) => ({ userId: id, ...r })) });
    await bumpPermVersion(tx, id);
    const name = shownName(u);
    await audit(tx, { actorId: actor.id, action: "user.permissions", entity: "user", entityId: id, before: JSON.parse(JSON.stringify(before)), after: JSON.parse(JSON.stringify(after)), summary: `Changed permissions of ${name}`, ip: actor.ip });
    return name;
  });
}
