import { requireStaffPage } from "@/server/access";
import type { Metadata } from "next";
import { KpiRow } from "@/components/ui/Kpi";
import { confirmPaymentsAction } from "@/features/admin/payments/actions";
import { paymentsConfig } from "@/features/admin/payments/config";
import { getMethodOptions, getPaymentKpis, getPayments } from "@/features/admin/payments/queries";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { parseListParams } from "@/lib/admin/resource";
import { formatNumber, formatPkr } from "@/lib/format";

export const metadata: Metadata = { title: "Payments" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function PaymentsPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("packages:viewAll", "/admin/customers/payments");
  const params = parseListParams(await searchParams);
  const [result, k, methods] = await Promise.all([getPayments(params), getPaymentKpis(), getMethodOptions()]);
  return (
    <ResourceTable
      config={{ ...paymentsConfig, filter: { label: "Method", options: methods } }}
      result={result}
      params={params}
      rowAction={confirmPaymentsAction}
      kpis={
        <KpiRow
          items={[
            { label: "Collected", value: formatPkr(k.collected) },
            { label: "Pending", value: formatNumber(k.pending) },
            { label: "Cashback due", value: formatNumber(k.cashback) },
          ]}
        />
      }
    />
  );
}
