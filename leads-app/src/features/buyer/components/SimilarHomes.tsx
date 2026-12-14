"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import type { CardListing } from "../types";
import { SeeAll } from "./Blocks";
import { ListingCard } from "./ListingCard";

const STEP = 4;

/** Similar homes (DESIGN_GUIDE 7.5): four at a time, nearest price first. */
export function SimilarHomes({ items, href }: { items: CardListing[]; href: string }) {
  const [page, setPage] = useState(0);
  if (!items.length) return null;
  const pages = Math.ceil(items.length / STEP);
  return (
    <section className="b-sec" aria-labelledby="similar">
      <div className="b-sh">
        <h2 id="similar">Similar homes</h2>
        <div className="b-row" style={{ gap: 14 }}>
          <SeeAll href={href}>See all</SeeAll>
          {pages > 1 && (
            <span className="b-row" style={{ gap: 8 }}>
              <button type="button" className="b-ib" style={{ borderRadius: "50%" }} onClick={() => setPage((page - 1 + pages) % pages)} aria-label="Previous homes">
                <Icon name="back" size={16} strokeWidth={2.4} />
              </button>
              <button type="button" className="b-ib" style={{ borderRadius: "50%" }} onClick={() => setPage((page + 1) % pages)} aria-label="More homes">
                <Icon name="next" size={16} strokeWidth={2.4} />
              </button>
            </span>
          )}
        </div>
      </div>
      <div className="b-grid" aria-live="polite">
        {items.slice(page * STEP, page * STEP + STEP).map((c) => (
          <ListingCard key={c.id} c={c} />
        ))}
      </div>
    </section>
  );
}
