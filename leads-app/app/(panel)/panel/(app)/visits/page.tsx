import type { Metadata } from "next";
import { VisitsView } from "@/components/app/VisitsView";
import { mayDo } from "@/lib/customer-nav";
import { listVisits } from "@/server/modules/visits/service";
import { requireCustomer } from "@/server/pages";

export const metadata: Metadata = { title: "Visits", robots: { index: false } };

export default async function VisitsPage() {
  const { me } = await requireCustomer("/visits", "listings:view");
  return <VisitsView {...await listVisits(me.user.id)} mayAnswer={mayDo(me.grants, "listings:update")} />;
}
