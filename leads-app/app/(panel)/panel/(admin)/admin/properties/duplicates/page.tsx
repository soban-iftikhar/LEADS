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
  const decided = stats.same + stats.different;
  const counts = [`${items.length} to check${stats.open > items.length ? ` (of ${stats.open})` : ""}`, stats.clusters > 0 && `${stats.clusters} merged automatically`, decided > 0 && `${decided} decided`].filter(Boolean).join(" · ");
  return (
    <>
      <PageHeader title="Duplicates" sub={`The same property posted on more than one portal. ${counts}`} />
      <section className="card dq">
        <DuplicateList items={items} selected={id} />
        {pair ? <DuplicateView pair={pair} /> : <div className="dq-none">Nothing to check right now. New pairs appear after the next crawl.</div>}
      </section>
    </>
  );
}
