import Image from "next/image";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/icons";
import type { CardListing } from "../types";
import { SaveButton } from "./SaveButton";

const ICON: Record<CardListing["features"][number]["icon"], IconName> = { size: "ruler", bed: "bed", bath: "bath", flag: "check", doc: "doc", floor: "layers" };

/** Property card: photo, price, title, 3–4 key facts and the save heart. The whole card opens the listing. */
export function ListingCard({ c, priority = false, highlight = false }: { c: CardListing; priority?: boolean; highlight?: boolean }) {
  return (
    <article className={`b-card${highlight ? " hl" : ""}`} data-listing={c.id}>
      <div className="ph">
        {c.image ? <Image src={c.image} alt="" fill sizes="(max-width: 860px) 100vw, (max-width: 1320px) 50vw, 320px" priority={priority} /> : null}
        <span className="tl">
          <span className="b-tag k">{c.kindLabel}</span>
          <span className="b-tag y">
            <Icon name="check" size={12} strokeWidth={3} />
            Checked
          </span>
        </span>
      </div>
      <span className="save">
        <SaveButton id={c.id} title={c.title} />
      </span>
      <div className="cb">
        <div className="pr">
          PKR {c.priceShort}
          {c.perUnit && <small>{c.perUnit.replace(/^PKR /, "")}</small>}
        </div>
        <Link href={c.href} className="tt">
          {c.title}
        </Link>
        {c.features.length > 0 && (
          <div className="specs">
            {c.features.map((f) => (
              <span key={f.text}>
                <Icon name={ICON[f.icon]} size={14} strokeWidth={2.2} />
                {f.text}
              </span>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
