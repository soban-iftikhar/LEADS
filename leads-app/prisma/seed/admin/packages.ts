import type { SeedContext } from "./context";
import packages from "./packages.json";

/** Taglines for the plans from config (the plans themselves come from seed_config.py). */
export async function seedPackages({ prisma }: SeedContext) {
  const plans = await prisma.packagePlan.findMany({ orderBy: [{ sortOrder: "asc" }, { leadCount: "asc" }], select: { id: true } });
  for (const [i, p] of plans.entries()) if (packages.taglines[i]) await prisma.packagePlan.update({ where: { id: p.id }, data: { tagline: packages.taglines[i] } });
  return Math.min(plans.length, packages.taglines.length);
}
