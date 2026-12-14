import type { Metadata } from "next";
import { saveApiKeyAction, testApiKeyAction } from "@/features/admin/api-keys/actions";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "API keys" };

export default async function ApiKeysPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("keys", searchParams)} save={saveApiKeyAction} rowAction={testApiKeyAction} />;
}
