import type { CardListing } from "../types";
import { SeeAll } from "./Blocks";
import { ListingCard } from "./ListingCard";
import { Rail } from "./Rail";

/** Similar homes under the property, nearest price first. */
export function SimilarHomes({ items, href }: { items: CardListing[]; href: string }) {
  if (!items.length) return null;
  return (
    <section className="b-sec" aria-label="Similar homes">
      <Rail label="Similar homes" head={<h2>Similar homes</h2>} actions={<SeeAll href={href}>See all</SeeAll>}>
        {items.map((c) => (
          <ListingCard key={c.id} c={c} />
        ))}
      </Rail>
    </section>
  );
}
