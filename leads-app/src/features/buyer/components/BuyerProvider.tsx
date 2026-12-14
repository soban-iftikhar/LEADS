"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { ApiError, buyerMe, buyerSave } from "@/lib/api";
import type { BuyerState } from "../types";
import { PhoneGate } from "./PhoneGate";

/**
 * Buyer session on the client: who is signed in, which homes are saved, and the phone check that
 * every contact action passes through (DESIGN_GUIDE 1.8, 5.12). `need()` runs the action at once
 * for a verified buyer, otherwise opens the phone gate and runs it right after.
 */

type Action = () => void | Promise<void>;
export type GateReason = "contact" | "save" | "visit" | "signin";

type Ctx = {
  state: BuyerState;
  ready: boolean;
  /** Read the session again, after signing in somewhere other than the gate. */
  refresh: () => Promise<void>;
  need: (reason: GateReason, action?: Action) => void;
  toast: (message: string) => void;
  isSaved: (id: string) => boolean;
  toggleSave: (id: string) => void;
  /** An API call failed: a missing phone check opens the gate, anything else becomes a toast. */
  fail: (e: unknown, retry?: Action) => void;
};

const EMPTY: BuyerState = { signedIn: false, verified: false, name: null, phoneMasked: null, saved: [] };
const BuyerCtx = createContext<Ctx | null>(null);

export function useBuyer(): Ctx {
  const ctx = useContext(BuyerCtx);
  if (!ctx) throw new Error("useBuyer must be used inside <BuyerProvider>");
  return ctx;
}

export function BuyerProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<BuyerState>(EMPTY);
  const [ready, setReady] = useState(false);
  const [gate, setGate] = useState<{ reason: GateReason; action?: Action } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const refresh = useCallback(
    () =>
      buyerMe()
        .catch(() => EMPTY)
        .then((next) => {
          setState(next);
          setReady(true);
        }),
    [],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const toast = useCallback((m: string) => {
    clearTimeout(timer.current);
    setMessage(m);
    timer.current = setTimeout(() => setMessage(null), 2600);
  }, []);

  const need = useCallback(
    (reason: GateReason, action?: Action) => {
      if (state.verified) void action?.();
      else setGate({ reason, action });
    },
    [state.verified],
  );

  const fail = useCallback(
    (e: unknown, retry?: Action) => {
      if (e instanceof ApiError && e.status === 401) {
        setState((s) => ({ ...s, verified: false }));
        setGate({ reason: "contact", action: retry });
        return;
      }
      toast(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    },
    [toast],
  );

  const savedSet = useMemo(() => new Set(state.saved), [state.saved]);
  const toggleSave = useCallback(
    (id: string) => {
      const run = async () => {
        const on = !savedSet.has(id);
        setState((s) => ({ ...s, saved: on ? [id, ...s.saved] : s.saved.filter((x) => x !== id) }));
        try {
          const r = await buyerSave(id, on);
          setState((s) => ({ ...s, saved: r.saved }));
          toast(on ? "Saved to your homes" : "Removed from saved");
        } catch (e) {
          setState((s) => ({ ...s, saved: on ? s.saved.filter((x) => x !== id) : [id, ...s.saved] }));
          fail(e, run);
        }
      };
      need("save", run);
    },
    [savedSet, need, toast, fail],
  );

  const value = useMemo<Ctx>(() => ({ state, ready, refresh, need, toast, isSaved: (id) => savedSet.has(id), toggleSave, fail }), [state, ready, refresh, need, toast, savedSet, toggleSave, fail]);

  return (
    <BuyerCtx.Provider value={value}>
      {children}
      {gate && (
        <PhoneGate
          reason={gate.reason}
          onClose={() => setGate(null)}
          onDone={async () => {
            const next = gate.action;
            setGate(null);
            await refresh();
            toast("Phone verified");
            // the session cookie is set; the action the buyer clicked goes ahead
            setTimeout(() => void next?.(), 0);
          }}
        />
      )}
      {message && (
        <div className="b-toast" role="status" aria-live="polite">
          <Icon name="check" size={16} strokeWidth={2.6} />
          {message}
        </div>
      )}
    </BuyerCtx.Provider>
  );
}
