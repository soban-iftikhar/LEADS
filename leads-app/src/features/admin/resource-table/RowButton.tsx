import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/icons";

/** One icon in a row's Actions; its name shows on hover. One that can't be used here stays, greyed, and says why. */
export function RowButton({ icon, label, onClick, danger, off }: { icon: IconName; label: string; onClick: () => void; danger?: boolean; /** Why it can't be used on this row. */ off?: string | false }) {
  return (
    <button className={cx("ib sm ghost", danger && "del")} type="button" aria-label={label} title={off ? `${label}: ${off}` : label} disabled={!!off} onClick={onClick}>
      <Icon name={icon} size={17} strokeWidth={1.9} />
    </button>
  );
}
