import { Empty } from "@/components/ui/Empty";

/** Shown when a panel user may open no screen at all (DR-47): nothing to click, who to ask. */
export function NoAccess() {
  return (
    <main style={{ minHeight: "70vh", display: "grid", placeItems: "center", padding: "48px 24px" }}>
      <Empty art="house" title="No access yet">
        Your account doesn&apos;t have any screens switched on. Contact the LEADS team and they will set up your access.
      </Empty>
    </main>
  );
}
