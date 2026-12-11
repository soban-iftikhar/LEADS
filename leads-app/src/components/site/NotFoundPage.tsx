import { Button } from "@/components/ui/Button";
import { Empty } from "@/components/ui/Empty";

/** The 404 body every site renders inside its own layout. */
export function NotFoundPage({ homeHref = "/" }: { homeHref?: string }) {
  return (
    <main style={{ minHeight: "70vh", display: "grid", placeItems: "center", padding: "48px 24px" }}>
      <Empty art="house" title="Page not found" action={<Button href={homeHref}>Go to the home page</Button>}>
        This page doesn&apos;t exist, or you don&apos;t have access to it.
      </Empty>
    </main>
  );
}
