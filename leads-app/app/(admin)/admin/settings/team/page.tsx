import type { Metadata } from "next";
import { headers } from "next/headers";
import { teamConfig } from "@/features/admin/team/config";
import { TeamTable } from "@/features/admin/team/TeamTable";
import { configFor } from "@/lib/admin/access";
import { parseListParams } from "@/lib/admin/resource";
import { listTeam, roleOptions } from "@/server/modules/admin/team";
import { requireAdmin } from "@/server/pages";

export const metadata: Metadata = { title: "Team" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function TeamScreen({ searchParams }: { searchParams: SP }) {
  const { grants } = await requireAdmin((await headers()).get("x-leads-path") ?? "/admin/settings/team");
  const params = parseListParams(await searchParams);
  const [result, roles] = await Promise.all([listTeam(params), roleOptions()]);
  return <TeamTable config={configFor(teamConfig, grants, "team")} result={result} params={params} roles={roles} />;
}
