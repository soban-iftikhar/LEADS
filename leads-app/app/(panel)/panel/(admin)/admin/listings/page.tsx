import type { Metadata } from "next";
import { ListingsScreen } from "@/features/admin/listings/ListingsScreen";
import { adminList, type SearchParams } from "@/features/admin/registry";

export const metadata: Metadata = { title: "All listings" };

export default async function ListingsPage({ searchParams }: { searchParams: SearchParams }) {
  return <ListingsScreen {...await adminList("listings", searchParams)} />;
}
