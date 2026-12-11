import { requireStaffPage } from "@/server/access";
import type { Metadata } from "next";
import { savePackageAction } from "@/features/admin/packages/actions";
import { packagesConfig } from "@/features/admin/packages/config";
import { getPackages } from "@/features/admin/packages/queries";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { parseListParams } from "@/lib/admin/resource";

export const metadata: Metadata = { title: "Packages" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function PackagesPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("settings:view", "/admin/settings/packages");
  const params = parseListParams(await searchParams);
  return <ResourceTable config={packagesConfig} result={await getPackages(params)} params={params} save={savePackageAction} />;
}
