"use client";

import { useState, type ReactNode } from "react";

type Props = { /** The heading, rendered on the server. */ children: ReactNode; points: { text: string }[] };

/** A lead on a phone, beside what is in it. Each point rings its part of the phone. */
export function LeadExplorer({ children, points }: Props) {
  const [on, setOn] = useState(0);
  const part = (i: number) => `ph-part ${on === i ? "on" : ""}`;
  return (
    <div className="ld" data-zoom>
      <div className="ld-copy">
        {children}
        <ul className="ld-points">
          {points.map((p, i) => (
            <li key={p.text}>
              <button type="button" aria-pressed={on === i} onClick={() => setOn(i)} onPointerEnter={(e) => e.pointerType === "mouse" && setOn(i)}>
                {p.text}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="ld-phone">
        <div className="phone" role="img" aria-label="Example of a lead on your phone: Bilal Ahmed replied that he is interested in your 10 marla house, with his number, budget and when he wants to buy.">
          <div className="ph-in">
            <div className="ph-top">
              <b>New lead</b>
              <span>10 Marla house, G-13/2</span>
            </div>
            <div className={part(0)}>
              <span className="av">BA</span>
              <span>
                <b>Bilal Ahmed</b>
                <span className="mono">0300 ••• ••••</span>
              </span>
            </div>
            <div className={part(1)}>
              <span className="ph-said">Ji, interested. Corner hai?</span>
            </div>
            <div className={part(2)}>
              <span className="ph-fact">
                Budget<b>2.8–3.2 Cr</b>
              </span>
              <span className="ph-fact">
                Wants to buy<b>In 1–3 months</b>
              </span>
            </div>
            <div className="ph-call">
              <span>Call</span>
              <span>WhatsApp</span>
            </div>
            <div className={`${part(3)} ph-report`}>Something wrong? Report this lead</div>
          </div>
        </div>
      </div>
    </div>
  );
}
