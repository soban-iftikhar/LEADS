"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Chip, DataTable, Empty, Section, useToast, type ChipTone, type Column } from "@/components/ui";
import { ApiError, answerVisit } from "@/lib/api";
import { formatPhone, toE164 } from "@/lib/format";
import { telHref } from "@/lib/links";
import type { VisitItem, VisitStatus } from "@/types/api";
import { PageHeader } from "./PageHeader";

const STATUS: Record<VisitStatus, { label: string; tone: ChipTone }> = {
  REQUESTED: { label: "Waiting for you", tone: "info" },
  CONFIRMED: { label: "Confirmed", tone: "live" },
  CANCELLED: { label: "Cancelled", tone: "draft" },
};

/** Visits buyers asked for: answer the new ones, call the buyer, look back at past ones. */
export function VisitsView({ upcoming, past, mayAnswer }: { upcoming: VisitItem[]; past: VisitItem[]; mayAnswer: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const answer = async (v: VisitItem, status: "CONFIRMED" | "CANCELLED") => {
    setBusy(v.id + status);
    try {
      await answerVisit(v.id, status);
      toast(status === "CONFIRMED" ? `Visit confirmed with ${v.buyerName}` : "Visit cancelled");
      router.refresh();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't save that. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const base: Column<VisitItem>[] = [
    { key: "when", header: "When", cell: (v) => <b style={{ whiteSpace: "nowrap" }}>{v.when}</b> },
    {
      key: "buyer",
      header: "Buyer",
      cell: (v) => (
        <div>
          <b>{v.buyerName}</b>
          {v.phone && (
            <div>
              <a href={telHref(toE164(v.phone))} className="mono muted" style={{ fontSize: 13 }}>
                {formatPhone(toE164(v.phone))}
              </a>
            </div>
          )}
        </div>
      ),
    },
    { key: "listing", header: "Property", cell: (v) => [v.listing.title, v.listing.localityName].filter(Boolean).join(" · ") },
    { key: "note", header: "Note", cell: (v) => <span className="muted">{v.note ?? "—"}</span> },
    { key: "status", header: "Status", cell: (v) => <Chip tone={STATUS[v.status].tone}>{v.past && v.status === "REQUESTED" ? "Not answered" : STATUS[v.status].label}</Chip> },
  ];
  const actions: Column<VisitItem> = {
    key: "acts",
    header: "",
    srHeader: "Actions",
    cell: (v) => (
      <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
        {v.status !== "CONFIRMED" && (
          <Button size="sm" variant="primary" loading={busy === `${v.id}CONFIRMED`} onClick={() => answer(v, "CONFIRMED")}>
            Confirm
          </Button>
        )}
        {v.status !== "CANCELLED" && (
          <Button size="sm" loading={busy === `${v.id}CANCELLED`} onClick={() => answer(v, "CANCELLED")}>
            Cancel
          </Button>
        )}
      </div>
    ),
  };

  return (
    <>
      <PageHeader title="Visits" sub="Buyers who want to see your property" />
      <Section title="Coming up" flush={upcoming.length > 0}>
        {upcoming.length ? <DataTable rows={upcoming} rowKey={(v) => v.id} columns={mayAnswer ? [...base, actions] : base} caption="Upcoming visits" /> : <Empty>No visits coming up. Buyers book them from your listing on LEADS.</Empty>}
      </Section>
      {past.length > 0 && (
        <Section title="Past" flush>
          <DataTable rows={past} rowKey={(v) => v.id} columns={base} caption="Past visits" />
        </Section>
      )}
    </>
  );
}
