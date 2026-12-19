"use client";

import { useState } from "react";
import { groupPk } from "@/lib/format";
import { cashback } from "./cashback";

type Plan = { id: string; name: string; leadCount: number; pricePerLeadPkr: string; deliveryDays: number };

/** Pick a package, say how many leads arrive, see the money that comes back. Prices are the live packages. */
export function PromiseCalculator({ plans, start }: { plans: Plan[]; start: number }) {
  const [at, setAt] = useState(start);
  const plan = plans[at];
  const [share, setShare] = useState(0.7);
  const delivered = Math.round(plan.leadCount * share);
  const { missing, amount } = cashback(plan.leadCount, delivered, Number(plan.pricePerLeadPkr));
  return (
    <div className="pc">
      <div className="pc-plans" role="group" aria-label="Package">
        {plans.map((p, i) => (
          <button key={p.id} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>
            {p.name}
          </button>
        ))}
      </div>
      <label htmlFor="del">
        <span>If we deliver</span>
        <b>
          {delivered} of {plan.leadCount} leads
        </b>
      </label>
      <input id="del" type="range" min={0} max={plan.leadCount} step={1} value={delivered} onChange={(e) => setShare(Number(e.target.value) / plan.leadCount)} style={{ "--v": `${(delivered / plan.leadCount) * 100}%` } as React.CSSProperties} />
      <p className="pc-out" aria-live="polite">
        <span>You get back</span>
        <b>PKR {groupPk(amount)}</b>
        <span>{missing === 0 ? "Every lead arrived, so there is nothing to refund." : `for ${missing} missed ${missing === 1 ? "lead" : "leads"}, after ${plan.deliveryDays} days`}</span>
      </p>
    </div>
  );
}
