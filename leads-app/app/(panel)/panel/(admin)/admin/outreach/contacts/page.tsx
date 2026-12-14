import type { Metadata } from "next";
import { saveContactAction } from "@/features/admin/contacts/actions";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "Contacts" };

export default async function ContactsPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("contacts", searchParams)} save={saveContactAction} />;
}
