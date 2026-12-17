import type { Metadata } from "next";
import { PageHeader } from "@/components/app/PageHeader";
import { DuplicateList } from "@/features/admin/duplicates/components/DuplicateList";
import { DuplicateView } from "@/features/admin/duplicates/components/DuplicateView";
import { getDuplicate, getDuplicateQueue, getDuplicateStats } from "@/features/admin/duplicates/queries";
import { isUuid } from "@/lib/ids";
import { requireStaffPage } from "@/server/access";

export const metadata: Metadata = { title: "Duplicates" };

type SP = Promise<{ p?: string }>;

export default async function DuplicatesPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("selection:view", "/admin/properties/duplicates");
  const { p } = await searchParams;
  const [items, stats] = await Promise.all([getDuplicateQueue(), getDuplicateStats()]);
  const id = p && isUuid(p) && items.some((i) => i.id === p) ? p : (items[0]?.id ?? null);
  const pair = id ? await getDuplicate(id) : null;
  return (
    <>
      <PageHeader title="Duplicates" sub={`The same property posted on more than one portal. ${stats.open} to check · ${stats.clusters} merged automatically · ${stats.same + stats.different} decided`} />
      <section className="card dq">
        <DuplicateList items={items} selected={id} />
        {pair ? <DuplicateView pair={pair} /> : <div className="dq-none">Nothing to check right now. New pairs appear after the next crawl.</div>}
      </section>
    </>
  );
}
