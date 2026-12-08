import { nextRun, type Repeat } from "@/lib/admin/schedule";
import type { SeedContext } from "./context";
import schedules from "./schedules.json";

/** Crawl schedules, matched by name. */
export async function seedSchedules({ prisma, now }: SeedContext) {
  for (const s of schedules) {
    const data = { portals: s.portals, target: s.target, repeat: s.repeat, active: s.active, nextRunAt: s.active ? nextRun(s.repeat as Repeat, now) : null, archivedAt: null };
    const found = await prisma.crawlSchedule.findFirst({ where: { name: s.name }, select: { id: true } });
    if (found) await prisma.crawlSchedule.update({ where: { id: found.id }, data });
    else await prisma.crawlSchedule.create({ data: { name: s.name, ...data } });
  }
  return schedules.length;
}
