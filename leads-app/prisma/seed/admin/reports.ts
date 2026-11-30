import type { SeedContext } from "./context";
import reports from "./reports.json";

/** Open reports on leads from the outreach fixture (which rebuilds those leads every run). */
export async function seedReports({ prisma }: SeedContext) {
  let n = 0;
  for (const r of reports) {
    const lead = await prisma.lead.findFirst({ where: { buyerName: r.buyer, listing: { slug: { startsWith: "seed-admin-" } } }, select: { id: true } });
    if (!lead) continue;
    await prisma.leadReport.upsert({ where: { leadId: lead.id }, create: { leadId: lead.id, reason: r.reason, details: r.details }, update: { reason: r.reason, details: r.details, status: "OPEN", decidedAt: null, decidedById: null, archivedAt: null } });
    await prisma.lead.update({ where: { id: lead.id }, data: { status: "REPORTED" } });
    n++;
  }
  return n;
}
