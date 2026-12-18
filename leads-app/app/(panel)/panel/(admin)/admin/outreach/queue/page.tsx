import type { Metadata } from "next";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { SendQueueScreen } from "@/features/admin/send-queue/SendQueueScreen";

export const metadata: Metadata = { title: "Send queue" };

export default async function SendQueuePage({ searchParams }: { searchParams: SearchParams }) {
  return <SendQueueScreen {...await adminList("queue", searchParams)} />;
}
