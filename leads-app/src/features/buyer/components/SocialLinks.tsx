import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/icons";
import type { FooterData } from "../types";

const ICON: Record<string, IconName> = { Facebook: "facebook", Instagram: "instagram", LinkedIn: "linkedin", TikTok: "tiktok", X: "xlogo", YouTube: "youtube" };

/** The company's own pages, as icons: top bar and footer. */
export function SocialLinks({ items, size }: { items: FooterData["social"]; size: number }) {
  return items.map((s) => (
    <a key={s.name} href={s.href} target="_blank" rel="noopener noreferrer" aria-label={`LEADS on ${s.name}`} data-net={s.name.toLowerCase()}>
      <Icon name={ICON[s.name] ?? "globe"} size={size} />
    </a>
  ));
}
