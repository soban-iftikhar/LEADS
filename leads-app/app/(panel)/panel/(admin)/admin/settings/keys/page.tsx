import { requireStaffPage } from "@/server/access";
import type { Metadata } from "next";
import { testApiKeyAction, saveApiKeyAction } from "@/features/admin/api-keys/actions";
import { apiKeysConfig } from "@/features/admin/api-keys/config";
import { getApiKeys } from "@/features/admin/api-keys/queries";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { parseListParams } from "@/lib/admin/resource";

export const metadata: Metadata = { title: "API keys" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function ApiKeysPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("settings:view", "/admin/settings/keys");
  const params = parseListParams(await searchParams);
  return <ResourceTable config={apiKeysConfig} result={await getApiKeys(params)} params={params} rowAction={testApiKeyAction} save={saveApiKeyAction} />;
}
