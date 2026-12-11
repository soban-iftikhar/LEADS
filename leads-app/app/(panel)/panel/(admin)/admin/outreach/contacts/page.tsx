import { requireStaffPage } from "@/server/access";
import type { Metadata } from "next";
import { saveContactAction } from "@/features/admin/contacts/actions";
import { contactsConfig } from "@/features/admin/contacts/config";
import { getContacts } from "@/features/admin/contacts/queries";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { parseListParams } from "@/lib/admin/resource";

export const metadata: Metadata = { title: "Contacts" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function ContactsPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("prospects:view", "/admin/outreach/contacts");
  const params = parseListParams(await searchParams);
  return <ResourceTable config={contactsConfig} result={await getContacts(params)} params={params} save={saveContactAction} />;
}
