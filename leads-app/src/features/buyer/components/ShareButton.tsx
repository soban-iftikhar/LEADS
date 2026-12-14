"use client";

import { Icon } from "@/components/ui/Icon";
import { useBuyer } from "./BuyerProvider";

/** The phone's own share sheet, or the link in the clipboard where there is none. */
export function ShareButton({ title }: { title: string }) {
  const { toast } = useBuyer();
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Link copied");
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) toast("Could not share. Copy the address instead.");
    }
  };
  return (
    <button type="button" className="b-btn o2" onClick={share}>
      <Icon name="share" size={17} strokeWidth={2.2} />
      Share
    </button>
  );
}
