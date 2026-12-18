import type { Metadata } from "next";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { SelectionScreen } from "@/features/admin/selection/SelectionScreen";

export const metadata: Metadata = { title: "Selection" };

export default async function SelectionPage({ searchParams }: { searchParams: SearchParams }) {
  return <SelectionScreen {...await adminList("selection", searchParams)} />;
}
