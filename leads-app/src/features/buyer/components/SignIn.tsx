"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useBuyer } from "./BuyerProvider";
import { PhoneForm } from "./PhoneGate";

/**
 * Phone sign-in inside a page. Signing in happens in the provider, so the header and the hearts
 * update too. With `next` the buyer moves on there; without it the same page renders again signed in.
 */
export function SignIn({ next }: { next?: string }) {
  const { state, ready, refresh } = useBuyer();
  const router = useRouter();

  useEffect(() => {
    if (!state.verified) return;
    if (next) router.replace(next);
    else router.refresh();
  }, [state.verified, next, router]);

  if (!ready || state.verified) return <p className="b-muted">Loading…</p>;
  return <PhoneForm onDone={refresh} />;
}
