"use client";

import { useEffect, useState } from "react";
import { getLiveCrawl } from "@/lib/api";
import { formatPkr } from "@/lib/format";
import type { LiveCrawl as Live } from "@/server/modules/admin/crawl-live";
import "./live-crawl.css";

const FAST_MS = 2000; // while a crawl is starting or running
const SLOW_MS = 10_000; // otherwise: enough to notice one started from another tab
const STUCK_MS = 45_000; // a requested crawl nobody picked up

const TONE: Record<string, string> = { running: "info", success: "ok", partial: "warn", failed: "warn" };
const WORD: Record<string, string> = { running: "Running", success: "Finished", partial: "Finished with gaps", failed: "Failed" };

function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
function ago(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86_400)} d ago`;
}

/** Crawlers > Sources: the latest crawl as it runs, its counters, and each ad as it is saved. */
export function LiveCrawl({ initial }: { initial: Live }) {
  const [live, setLive] = useState(initial);
  const [now, setNow] = useState(() => Date.now());
  const busy = live.starting !== null || live.run?.status === "running";

  // poll: fast while something is happening, slow otherwise, paused while the tab is hidden
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (!document.hidden) {
        try {
          const next = await getLiveCrawl();
          if (!stop) setLive(next);
        } catch {
          // a missed poll is retried on the next tick
        }
      }
      if (!stop) timer = setTimeout(tick, busy ? FAST_MS : SLOW_MS);
    };
    timer = setTimeout(tick, busy ? FAST_MS : SLOW_MS);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [busy]);

  // the clocks move every second while a crawl runs
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [busy]);

  const { run, starting, ads } = live;
  const total = run?.portals.reduce(
    (t, p) => ({ pages: t.pages + p.pages, seen: t.seen + p.seen, fresh: t.fresh + p.fresh, updated: t.updated + p.updated, rejected: t.rejected + p.rejected }),
    { pages: 0, seen: 0, fresh: 0, updated: 0, rejected: 0 },
  );
  const names = run?.portals.map((p) => p.name).join(", ");

  return (
    <section className="card lc" aria-labelledby="lc-h" aria-busy={busy}>
      <header className="lc-head">
        <h2 id="lc-h">Live crawl</h2>
        {starting ? (
          <span className="pill info">
            <i className="lc-dot" aria-hidden="true" />
            Starting {starting.portals.join(", ")}…
          </span>
        ) : run ? (
          <span className={`pill ${TONE[run.status] ?? "neutral"}`}>
            <i className={run.status === "running" ? "lc-dot" : undefined} aria-hidden="true" />
            {WORD[run.status] ?? run.status} · {names}
          </span>
        ) : null}
        {run && !starting && (
          <span className="lc-time">
            {run.status === "running"
              ? clock(now - Date.parse(run.startedAt))
              : `${ago(now - Date.parse(run.finishedAt ?? run.startedAt))} · took ${clock(Date.parse(run.finishedAt ?? run.startedAt) - Date.parse(run.startedAt))}`}
          </span>
        )}
      </header>

      {run?.what && !starting && <p className="lc-what">{run.what}</p>}

      {starting && now - Date.parse(starting.since) > STUCK_MS && (
        <p className="lc-note">Nothing has picked this up yet. The crawler service (the Celery worker and beat) has to be running for Crawl now to start.</p>
      )}

      {!run && !starting ? (
        <p className="lc-empty">No crawl yet. Press Crawl now on a source below to start one, and it will show here as it runs.</p>
      ) : (
        <>
          {total && (
            <dl className="lc-nums">
              <div><dt>Pages read</dt><dd>{total.pages}</dd></div>
              <div><dt>Ads found{run?.cap ? ` (cap ${run.cap} per source)` : ""}</dt><dd>{total.seen}</dd></div>
              <div><dt>New</dt><dd>{total.fresh}</dd></div>
              <div><dt>Updated</dt><dd>{total.updated}</dd></div>
              <div><dt>Skipped</dt><dd>{total.rejected}</dd></div>
            </dl>
          )}
          {run?.portals.some((p) => p.error) && (
            <p className="lc-note">{run.portals.filter((p) => p.error).map((p) => `${p.name}: ${p.error}`).join(" · ")}</p>
          )}
          {ads.length > 0 ? (
            <ol className="lc-feed" aria-label="Ads saved by this crawl, newest first" aria-live="polite">
              {ads.map((a) => (
                <li key={a.id}>
                  <span className="lc-ph" aria-hidden="true">
                    {/* photos come from the portals' own image hosts, so they can't go through next/image */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {a.photo ? <img src={a.photo} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}
                  </span>
                  <span className="lc-tx">
                    <a href={a.url} target="_blank" rel="noopener noreferrer">{a.title}</a>
                    <span>{a.portal} · {a.place}</span>
                  </span>
                  <b className="lc-price">{formatPkr(a.price)}{a.rent ? "/mo" : ""}</b>
                  <span className={`pill ${a.fresh ? "acc" : "neutral"}`}>{a.fresh ? "New" : "Updated"}</span>
                  <time dateTime={a.at}>{ago(now - Date.parse(a.at))}</time>
                </li>
              ))}
            </ol>
          ) : (
            <p className="lc-empty">{busy ? "Reading the first pages… ads appear here as they are saved." : "This crawl saved no ads."}</p>
          )}
        </>
      )}
    </section>
  );
}
