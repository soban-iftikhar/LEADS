import type { Metadata } from "next";
import { ListingsScreen } from "@/features/admin/listings/ListingsScreen";
import { adminList, type SearchParams } from "@/features/admin/registry";

export const metadata: Metadata = { title: "Review queue" };

export default async function ReviewQueuePage({ searchParams }: { searchParams: SearchParams }) {
  return <ListingsScreen {...await adminList("review", searchParams)} />;
}
