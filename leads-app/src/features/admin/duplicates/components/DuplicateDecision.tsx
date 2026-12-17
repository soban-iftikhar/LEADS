"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useOnline } from "@/lib/hooks/useOnline";
import { decideDuplicateAction, undoDuplicateAction } from "../actions";

/** Same property / Different properties. Both can be undone from the toast. */
export function DuplicateDecision({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const [pending, start] = useTransition();

  const decide = (verdict: "SAME" | "DIFFERENT") =>
    start(async () => {
      const r = await decideDuplicateAction({ id, verdict });
      if (!r.ok) return toast(r.error);
      router.replace("/admin/properties/duplicates", { scroll: false });
      toast(r.message, {
        undo: () =>
          start(async () => {
            const u = await undoDuplicateAction({ id });
            toast(u.ok ? u.message : u.error);
            if (u.ok) router.replace(`/admin/properties/duplicates?p=${id}`, { scroll: false });
          }),
      });
    });

  const off = online ? undefined : "You're offline. Changes are paused until you're back.";
  return (
    <div className="decide dup-decide">
      <Button variant="primary" onClick={() => decide("SAME")} loading={pending} disabled={!online} title={off}>Same property</Button>
      <Button variant="secondary" onClick={() => decide("DIFFERENT")} loading={pending} disabled={!online} title={off}>Different properties</Button>
    </div>
  );
}
