"use client";

import { useState } from "react";
import { ListingPic } from "@/components/ui/ListingPic";

const AUD = {
  seller: {
    title: "My property",
    meta: "1 listing",
    rows: [{ name: "10 Marla house", loc: "G-13/2, Islamabad", leads: "12", kind: "HOUSE" as const, hot: true }],
  },
  agency: {
    title: "Al-Noor Estate · 24 listings",
    meta: "This month",
    rows: [
      { name: "10 Marla house", loc: "G-13/2, Islamabad", leads: "12", kind: "HOUSE" as const, hot: true },
      { name: "1 Kanal plot", loc: "DHA Phase 2", leads: "7", kind: "PLOT" as const, hot: false },
      { name: "5 Marla house", loc: "Bahria Town Phase 8", leads: "9", kind: "HOUSE" as const, hot: false },
      { name: "8 Marla house", loc: "B-17, Islamabad", leads: "4", kind: "HOUSE" as const, hot: false },
    ],
  },
};

type Text = { kicker: string; title: string; highlight: string; owner: { text: string }[]; agency: { text: string }[] };

/** The same account for one owner or a whole agency: switch between them to see what each one gets. */
export function AgencyTabs({ text }: { text: Text }) {
  const [aud, setAud] = useState<"seller" | "agency">("agency");
  const a = AUD[aud];
  return (
    <div className="ag" data-zoom>
      <div>
        <div className="head rv" data-rv="ag" data-rv-group="ag">
          <p className="kicker">{text.kicker}</p>
          <h2 id="ag-h">
            {text.title}
            {text.highlight && <> <span className="mk">{text.highlight}</span></>}
          </h2>
        </div>
        <div className="ag-tabs" role="group" aria-label="Account type">
          <button type="button" aria-pressed={aud === "seller"} onClick={() => setAud("seller")}>
            Owner
          </button>
          <button type="button" aria-pressed={aud === "agency"} onClick={() => setAud("agency")}>
            Agency
          </button>
        </div>
        <ul className="ag-points" aria-live="polite">
          {(aud === "seller" ? text.owner : text.agency).map(({ text: p }) => (
            <li key={aud + p}>{p}</li>
          ))}
        </ul>
      </div>
      <div className="ag-list" role="img" aria-label={aud === "seller" ? "Example: one owner's listing with its leads" : "Example: an agency's listings, each with its own leads"}>
        <p>
          <b>{a.title}</b>
          <span>{a.meta}</span>
        </p>
        {a.rows.map((r) => (
          <div key={aud + r.name} className="ag-row">
            <ListingPic kind={r.kind} hot={r.hot} />
            <span>
              <b>{r.name}</b>
              {r.loc}
            </span>
            <span>
              <b>{r.leads}</b>
              leads
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
