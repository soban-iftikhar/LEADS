import type { Metadata } from "next";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { saveTeamAction, toggleTeamAction } from "@/features/admin/team/actions";
import { teamConfig } from "@/features/admin/team/config";
import { getTeam } from "@/features/admin/team/queries";
import { parseListParams } from "@/lib/admin/resource";
import { requireAdmin } from "@/server/pages";

export const metadata: Metadata = { title: "Team" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function TeamPage({ searchParams }: { searchParams: SP }) {
  const { admin } = await requireAdmin("/admin/settings/team");
  const params = parseListParams(await searchParams);
  return <ResourceTable config={teamConfig} result={await getTeam(params, admin.id)} params={params} rowAction={toggleTeamAction} save={saveTeamAction} />;
}
