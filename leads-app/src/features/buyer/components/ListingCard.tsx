import Image from "next/image";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/icons";
import type { CardListing, Fact } from "../types";
import { CardActions } from "./CardActions";
import { SaveButton } from "./SaveButton";

export const FACT_ICON: Record<Fact["icon"], IconName> = { type: "tag", size: "ruler", bed: "bed", bath: "bath" };

/** Property card: photo, place, title, type and size, price and the two ways to reach the seller. The whole card opens the listing. */
export function ListingCard({ c, priority = false }: { c: CardListing; priority?: boolean }) {
  return (
    <article className="b-card">
      <div className="ph">
        {c.image ? (
          <Image src={c.image} alt="" fill sizes="(max-width: 640px) 90vw, (max-width: 1000px) 46vw, 430px" priority={priority} />
        ) : (
          <span className="b-nophoto">
            <Icon name="img" size={26} />
            No photo yet
          </span>
        )}
      </div>
      <span className="save">
        <SaveButton id={c.id} title={c.title} />
      </span>
      <div className="cb">
        <p className="loc">
          <Icon name="pin" size={15} strokeWidth={2.2} />
          <span>{[c.locality, c.city].filter(Boolean).join(", ")}</span>
        </p>
        <h3>
          <Link href={c.href} className="tt">
            {c.title}
          </Link>
        </h3>
        <ul className="facts">
          {c.facts.map((f) => (
            <li key={f.icon}>
              <Icon name={FACT_ICON[f.icon]} size={17} />
              <span>{f.text}</span>
            </li>
          ))}
        </ul>
        <div className="pr">
          <b>PKR {c.priceShort}</b>
          {c.perUnit && <small>{c.perUnit}</small>}
        </div>
        <CardActions id={c.id} title={c.title} />
      </div>
    </article>
  );
}
