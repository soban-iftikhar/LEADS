import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/app/PageHeader";

/** Shown in place of a screen the member's role doesn't open. */
export function NoAccess({ home }: { home: string | null }) {
  return (
    <>
      <PageHeader title="No access" sub="Your role doesn't include this screen." />
      <section className="card">
        <div className="cb" style={{ display: "flex", flexDirection: "column", gap: 14, alignItems: "flex-start" }}>
          <p style={{ margin: 0 }}>If you need it for your work, ask a Super Admin to add it to your role under Settings, Roles &amp; permissions.</p>
          {home ? <Button href={home}>Go to a screen you can open</Button> : <p style={{ margin: 0 }}>Your role has no screens yet.</p>}
        </div>
      </section>
    </>
  );
}
