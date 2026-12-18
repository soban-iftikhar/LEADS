import { TableSkeleton } from "@/features/admin/resource-table/TableSkeleton";

export default function Loading() {
  return <TableSkeleton stats={false} />;
}
