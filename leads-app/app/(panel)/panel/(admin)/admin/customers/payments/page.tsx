import type { Metadata } from "next";
import { confirmPaymentsAction, savePaymentAction } from "@/features/admin/payments/actions";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "Payments" };

export default async function PaymentsPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("payments", searchParams)} save={savePaymentAction} rowAction={confirmPaymentsAction} />;
}
