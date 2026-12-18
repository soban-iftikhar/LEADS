import { Skeleton } from "@/components/ui/Skeleton";
import "./form-page.css";

/** Loading state of an add or edit page: the title, then a form of two columns. */
export function FormSkeleton() {
  return (
    <>
      <div style={{ display: "grid", justifyItems: "center", gap: 8 }}>
        <Skeleton w={220} h={32} />
        <Skeleton w={300} h={18} />
      </div>
      <section className="card fp" aria-busy="true" aria-label="Loading">
        <Skeleton w={180} h={22} />
        <div className="fp-g">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} h={64} />
          ))}
        </div>
      </section>
    </>
  );
}
