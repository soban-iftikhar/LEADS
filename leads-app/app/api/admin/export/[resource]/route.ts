import { adminResource } from "@/features/admin/registry";
import { cellText, csvCell, csvLine } from "@/lib/admin/csv";
import { EXPORT_BATCH, PDF_MAX_ROWS } from "@/lib/admin/constants";
import { parseListParams, type Column, type ListFn, type ListParams, type Row } from "@/lib/admin/resource";
import { formatDay, formatNumber } from "@/lib/format";
import { actorOf, mayInConsole } from "@/server/access";
import { forbidden, notFound } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { tablePdf } from "@/server/modules/admin/export-pdf";
import { siteTheme } from "@/server/modules/site/theme";

type Resource = ReturnType<typeof adminResource>;

// GET /api/admin/export/<resource>?format=pdf|csv&cols=a,b&<same params as the screen>
export const GET = route<"session", undefined, undefined, { resource: string }>({
  auth: "session",
  handler: async ({ request, params, auth }) => {
    const resource = adminResource(params.resource);
    const { config, list, view } = resource;
    const actor = await actorOf(auth);
    if (!config.perms.export) throw notFound();
    // the list itself and the download: nobody exports what they can't open
    if (!mayInConsole(actor, view) || !mayInConsole(actor, config.perms.export)) throw forbidden();

    const query = Object.fromEntries(request.nextUrl.searchParams);
    const list_ = parseListParams(query);
    const picked = new Set((query.cols ?? "").split(","));
    const columns = config.columns.filter((c) => c.fixed || (query.cols ? picked.has(c.key) : !c.off));
    const name = `leads-${params.resource}-${new Date().toISOString().slice(0, 10)}`;

    if (query.format === "pdf") {
      const file = await pdf(resource, list_, columns);
      return new Response(new Uint8Array(file), { headers: download(`${name}.pdf`, "application/pdf") });
    }
    return new Response(csv(list, list_, columns), { headers: download(`${name}.csv`, "text/csv; charset=utf-8") });
  },
});

const download = (file: string, type: string) => ({ "Content-Type": type, "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "no-store" });

async function* pages(list: ListFn, params: ListParams): AsyncGenerator<{ rows: Row[]; total: number }> {
  let seen = 0;
  for (let page = 1; ; page++) {
    const { rows, total } = await list({ ...params, page }, EXPORT_BATCH);
    yield { rows, total };
    seen += rows.length;
    if (rows.length < EXPORT_BATCH || seen >= total) return;
  }
}

/** Streamed page by page, so a long list never sits in memory. */
function csv(list: ListFn, params: ListParams, columns: Column[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(ctl) {
      try {
        // the mark at the start tells Excel the file is UTF-8
        ctl.enqueue(enc.encode("﻿" + csvLine(["S.No", ...columns.map((c) => (c.type === "money" ? `${c.label} (PKR)` : c.label))])));
        let n = 0;
        for await (const { rows } of pages(list, params)) for (const r of rows) ctl.enqueue(enc.encode(csvLine([String(++n), ...columns.map((c) => csvCell(c, r.cells[c.key]))])));
        ctl.close();
      } catch (e) {
        console.error("[admin] export failed:", e);
        ctl.error(e);
      }
    },
  });
}

async function pdf(resource: Resource, params: ListParams, columns: Column[]): Promise<Buffer> {
  const rows: Row[] = [];
  let total = 0;
  for await (const p of pages(resource.list, params)) {
    total = p.total;
    rows.push(...p.rows);
    if (rows.length >= PDF_MAX_ROWS) break;
  }
  const shown = rows.slice(0, PDF_MAX_ROWS);
  const used = await filtersUsed(resource, params);
  return tablePdf({
    theme: await siteTheme(),
    title: resource.config.title,
    lines: [
      ...(used ? [used] : []),
      `${formatDay(new Date())}  ·  ${total > shown.length ? `First ${formatNumber(shown.length)} of ${formatNumber(total)} records (the CSV has them all)` : `${formatNumber(total)} ${total === 1 ? "record" : "records"}`}`,
    ],
    columns: [{ label: "S.No", right: true }, ...columns.map((c) => ({ label: c.label, right: c.type === "num" || c.type === "money" }))],
    rows: shown.map((r, i) => [String(i + 1), ...columns.map((c) => cellText(c, r.cells[c.key]))]),
  });
}

/** "Tab: Live  ·  City: Islamabad  ·  Search: G-13", so a printed list says what it holds. */
async function filtersUsed({ config, options = {} }: Resource, params: ListParams): Promise<string> {
  const tab = params.tab === "all" ? undefined : (config.tabs?.find((t) => t.value === params.tab)?.label ?? (config.restorable && params.tab === "archived" ? "Deleted" : undefined));
  const filters = await Promise.all(
    (config.filters ?? []).flatMap((f) => {
      const v = params.f[f.key];
      if (!v) return [];
      return [(async () => `${f.label}: ${((await options[f.key]?.()) ?? f.options ?? []).find((o) => o.value === v)?.label ?? v.replace("~", " to ")}`)()];
    }),
  );
  return [...(tab ? [tab] : []), ...filters, ...(params.q ? [`Search: ${params.q}`] : [])].join("  ·  ");
}
