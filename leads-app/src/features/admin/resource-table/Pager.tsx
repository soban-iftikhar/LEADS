import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/icons";
import { PAGE_SIZES } from "@/lib/admin/constants";
import type { ListParams } from "@/lib/admin/resource";
import { formatNumber } from "@/lib/format";

type Props = { page: number; size: number; total: number; hrefFor: (patch: Partial<ListParams>) => string; set: (patch: Partial<ListParams>) => void };

/** "Records: 312", how many per page, "21–40 of 312", and first / previous / next / last. */
export function Pager({ page, size, total, hrefFor, set }: Props) {
  const pages = Math.max(1, Math.ceil(total / size));
  const from = total ? (page - 1) * size + 1 : 0;
  const to = Math.min(total, page * size);
  const step = (label: string, icons: IconName[], target: number) => {
    const art = icons.map((n, i) => <Icon key={i} name={n} size={15} />);
    return target < 1 || target > pages || target === page ? (
      <span className="pg off" aria-hidden="true">
        {art}
      </span>
    ) : (
      <Link className="pg" href={hrefFor({ page: target })} scroll={false} aria-label={label}>
        {art}
      </Link>
    );
  };
  return (
    <div className="foot">
      <span>Records: {formatNumber(total)}</span>
      <div className="foot-r">
        <label>
          Records Per Page
          <select className="f-in" value={size} onChange={(e) => set({ size: Number(e.target.value), page: 1 })}>
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <span className="num">
          {formatNumber(from)}–{formatNumber(to)} of {formatNumber(total)}
        </span>
        <nav className="pager" aria-label="Pages">
          {step("First page", ["back", "back"], 1)}
          {step("Previous page", ["back"], page - 1)}
          {step("Next page", ["chev"], page + 1)}
          {step("Last page", ["chev", "chev"], pages)}
        </nav>
      </div>
    </div>
  );
}
