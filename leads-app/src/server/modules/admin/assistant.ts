import "server-only";
import { formatNumber, formatPkr } from "@/lib/format";
import { prisma } from "@/server/db";
import { notArchived } from "@/server/db/soft-delete";
import { activeRegions } from "@/server/modules/catalog/service";
import { portalHealth } from "./crawlers";
import { hotAreas } from "./market";
import { overview } from "./overview";
import { startOfToday } from "./periods";

/**
 * Ghar in the admin (ADMIN_BUILD 6.10): plain rules over the same queries the dashboards use, so
 * its numbers always match the screens. It only answers; it never starts a conversation.
 */

export type Answer = { text: string; href?: string; linkLabel?: string };

const plural = (n: number, one: string, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`;

async function leadsToday(): Promise<Answer> {
  const [today, week] = await Promise.all([
    prisma.lead.count({ where: { ...notArchived(), deliveredAt: { gte: startOfToday() } } }),
    overview({ regionId: null, range: "week" }),
  ]);
  return { text: `${plural(today, "lead")} delivered today, ${formatNumber(week.delivered)} this week (target ${formatNumber(week.target)}).`, href: "/admin/leads", linkLabel: "See all leads" };
}

async function hottestArea(): Promise<Answer> {
  const regions = await activeRegions();
  const best = (await Promise.all(regions.map(async (r) => ({ r, top: (await hotAreas({ regionId: r.id, type: "house", size: "10" }))[0] })))).filter((x) => x.top).sort((a, b) => b.top.buyersPerHome - a.top.buyersPerHome)[0];
  if (!best) return { text: "No prices yet. Hot areas appear after the next crawl.", href: "/admin/market", linkLabel: "Open market" };
  return {
    text: `${best.top.name} in ${best.r.name}: ${best.top.buyersPerHome.toFixed(1)} buyers for each 10 Marla house on sale (${best.top.level}).`,
    href: `/admin/market?city=${best.r.slug}&area=${best.top.slug}`,
    linkLabel: `Open ${best.top.name}`,
  };
}

async function stuck(): Promise<Answer> {
  const o = await overview({ regionId: null, range: "week" });
  const n = o.needs;
  const parts = [
    n.replies && plural(n.replies, "reply", "replies") + " to check",
    n.review && plural(n.review, "listing") + " to review",
    n.behind && plural(n.behind, "package") + " behind",
    n.reports && plural(n.reports, "lead report"),
    n.problems.length && n.problems.join(", "),
  ].filter(Boolean);
  return parts.length ? { text: `Waiting on you: ${parts.join(" · ")}.`, href: "/admin", linkLabel: "Open overview" } : { text: "Nothing is stuck right now." };
}

async function behind(): Promise<Answer> {
  const o = await overview({ regionId: null, range: "week" });
  if (!o.needs.behind) return { text: "No package is behind. Every active order is on pace." };
  return { text: `${plural(o.needs.behind, "package")} behind: ${o.needs.behindNames.join(", ")}.`, href: "/admin/customers/orders?tab=behind", linkLabel: "See orders" };
}

async function revenue(): Promise<Answer> {
  const o = await overview({ regionId: null, range: "month" });
  return { text: `${formatPkr(o.revenue)} collected this month.`, href: "/admin/customers/payments", linkLabel: "See payments" };
}

async function crawlers(): Promise<Answer> {
  const h = await portalHealth();
  const blocked = h.filter((p) => p.health === "blocked").map((p) => p.name);
  const running = h.filter((p) => p.health === "running").length;
  return { text: `${running} of ${h.length} portals running${blocked.length ? `; blocked: ${blocked.join(", ")}` : ""}.`, href: "/admin/crawlers/sources", linkLabel: "See sources" };
}

// first match wins; Roman Urdu words people type are included
const RULES: [RegExp, () => Promise<Answer>][] = [
  [/behind|package|peeche/, behind],
  [/stuck|waiting|pending|needs|review|kya bacha/, stuck],
  [/hot|area|demand|sector|market/, hottestArea],
  [/lead|aaj|today/, leadsToday],
  [/revenue|money|paid|paise|payment|sales/, revenue],
  [/crawl|portal|blocked|zameen|olx|graana|ilaan/, crawlers],
];

const HELP: Answer = { text: "I can tell you about leads today, the hottest area, what's stuck, packages behind, revenue and crawlers. Try one of the buttons." };

export async function answerQuestion(question: string): Promise<Answer> {
  const q = question.toLowerCase();
  if (/^(hi|hello|salam|aoa|hey)\b/.test(q)) return { text: "Salam! What do you want to check?" };
  const rule = RULES.find(([re]) => re.test(q));
  return rule ? rule[1]() : HELP;
}
