import type { Metadata } from "next";
import { forBuyers, supportConfig } from "@/features/admin/buyers/config";
import { SupportScreen } from "@/features/admin/buyers/SupportScreen";
import { listSupport } from "@/server/modules/admin/buyers";
import { parseListParams } from "@/lib/admin/resource";
import { requireStaffPage } from "@/server/access";

export const metadata: Metadata = { title: "Messages" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function MessagesPage({ searchParams }: { searchParams: SP }) {
  const actor = await requireStaffPage("buyers:view", "/admin/buyers/messages");
  const params = parseListParams(await searchParams);
  return <SupportScreen config={forBuyers(supportConfig, actor.grants)} result={await listSupport(params, actor)} params={params} />;
}
