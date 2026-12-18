import { Skeleton } from "@/components/ui/Skeleton";

/** Loading state of a list screen: title, stats, filters and rows. */
export function TableSkeleton({ rows = 8, stats = true }: { rows?: number; stats?: boolean }) {
  return (
    <>
      <Skeleton w={260} h={34} />
      {stats && (
        <div className="stat-row">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} h={84} />
          ))}
        </div>
      )}
      <Skeleton h={66} />
      <section className="card" aria-busy="true" aria-label="Loading">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} style={{ padding: "14px 20px", borderBottom: "1px solid var(--line)" }}>
            <Skeleton h={22} />
          </div>
        ))}
      </section>
    </>
  );
}
