"use client";

import { useEffect, useState } from "react";
import type { ActionResult } from "@/lib/admin/action-result";

/** Loads a dialog's data once when it opens. */
export function useLoaded<T>(load: () => Promise<ActionResult<T>>): { data: T | null; error: string | null } {
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    let live = true;
    const fail = () => live && setState({ data: null, error: "Something went wrong. Close this and try again." });
    load()
      .then((r) => {
        if (!live) return;
        if (r.ok && r.data) setState({ data: r.data, error: null });
        else if (!r.ok) setState({ data: null, error: r.error });
        else fail();
      })
      .catch(fail);
    return () => {
      live = false;
    };
    // the dialog is mounted per user, so the loader never changes while it is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return state;
}
