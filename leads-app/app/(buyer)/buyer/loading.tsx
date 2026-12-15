import { Skeleton } from "@/components/ui/Skeleton";

/** Shown at once on a click while the next page loads, so the site never looks stuck. */
export default function Loading() {
  return (
    <div className="b-wrap b-loading" aria-busy="true" aria-label="Loading">
      <section className="b-hero">
        <div className="copy">
          <Skeleton w={220} h={26} />
          <Skeleton w="80%" h={56} />
          <Skeleton w="60%" h={18} />
          <Skeleton w={260} h={44} />
        </div>
        <Skeleton h={320} />
      </section>
      <div className="b-loading-row">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} h={260} />
        ))}
      </div>
    </div>
  );
}
