import { requireStaffPage } from "@/server/access";
import type { Metadata } from "next";
import { PageHeader } from "@/components/app/PageHeader";
import { ReplyInbox } from "@/features/admin/replies/components/ReplyInbox";
import { ReplyThread } from "@/features/admin/replies/components/ReplyThread";
import { getReplyInbox, getReplyThread } from "@/features/admin/replies/queries";
import { isUuid } from "@/lib/ids";

export const metadata: Metadata = { title: "Replies" };

type SP = Promise<{ r?: string }>;

export default async function RepliesPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("replies:view", "/admin/outreach/replies");
  const { r } = await searchParams;
  const items = await getReplyInbox();
  // ?r= picks a reply; otherwise the oldest one waiting
  const id = r && isUuid(r) && items.some((i) => i.id === r) ? r : (items[0]?.id ?? null);
  const thread = id ? await getReplyThread(id) : null;
  return (
    <>
      <PageHeader title="Replies" sub={`${items.length} ${items.length === 1 ? "reply" : "replies"} the AI wasn't sure about`} />
      <section className="card inbox">
        <ReplyInbox items={items} selected={id} />
        {thread ? <ReplyThread t={thread} /> : <div className="conv-empty">Nothing to read right now.</div>}
      </section>
    </>
  );
}
