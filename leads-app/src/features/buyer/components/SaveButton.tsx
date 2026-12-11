"use client";

import { Icon } from "@/components/ui/Icon";
import { useBuyer } from "./BuyerProvider";

/** Heart on a card or the property page. Saving needs a verified phone (the gate opens first). */
export function SaveButton({ id, title, className = "b-heart" }: { id: string; title: string; className?: string }) {
  const { isSaved, toggleSave } = useBuyer();
  const on = isSaved(id);
  return (
    <button type="button" className={className} aria-pressed={on} aria-label={on ? `Remove ${title} from saved` : `Save ${title}`} onClick={() => toggleSave(id)}>
      <Icon name="heart" size={18} strokeWidth={2.2} />
    </button>
  );
}
