"use client";

import { useReportWebVitals } from "next/web-vitals";
import { useEffect } from "react";

type Vital = { name: string; value: number; path: string; device: "mobile" | "desktop" };
type Report = { message: string; stack?: string; path: string };

const KEPT = new Set(["LCP", "INP", "CLS", "FCP", "TTFB"]);
const FLUSH_MS = 10_000;
const MAX_ERRORS_PER_PAGE = 10; // a loop throwing every frame shouldn't flood the server

const vitals: Vital[] = [];
const errors: Report[] = [];
let sentErrors = 0;

const device = (): Vital["device"] => (window.matchMedia("(max-width: 860px)").matches ? "mobile" : "desktop");

function send(url: string, body: unknown) {
  const blob = new Blob([JSON.stringify(body)], { type: "application/json" });
  // sendBeacon survives the page closing; fetch keepalive is the fallback
  if (!navigator.sendBeacon?.(url, blob)) void fetch(url, { method: "POST", body: blob, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {});
}

function flush() {
  if (vitals.length) send("/api/telemetry/vitals", { vitals: vitals.splice(0, 20) });
  if (errors.length) send("/api/telemetry/errors", { errors: errors.splice(0, 10) });
}

/** Reports Core Web Vitals and browser errors from real visitors, batched (Site health in admin). */
export function Telemetry() {
  useReportWebVitals((m) => {
    if (KEPT.has(m.name)) vitals.push({ name: m.name, value: m.value, path: location.pathname, device: device() });
  });

  useEffect(() => {
    const add = (message: string, stack?: string) => {
      if (sentErrors >= MAX_ERRORS_PER_PAGE) return;
      sentErrors++;
      errors.push({ message: message.slice(0, 1000), stack: stack?.slice(0, 8000), path: location.pathname });
    };
    const onError = (e: ErrorEvent) => add(e.message || "Script error", e.error instanceof Error ? e.error.stack : undefined);
    const onRejection = (e: PromiseRejectionEvent) => {
      const r: unknown = e.reason;
      add(r instanceof Error ? r.message : String(r), r instanceof Error ? r.stack : undefined);
    };
    const onHide = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    const t = setInterval(flush, FLUSH_MS);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      clearInterval(t);
    };
  }, []);

  return null;
}
