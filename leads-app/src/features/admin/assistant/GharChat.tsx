"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import type { GharAnswer } from "@/components/brand/Ghar";
import "./ghar.css";

// the bot and its panel load after the page, so they never hold up the first paint
const Ghar = dynamic(() => import("@/components/brand/Ghar").then((m) => m.Ghar), { ssr: false });

async function ask(message: string): Promise<GharAnswer> {
  const res = await fetch("/api/admin/assistant/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }), credentials: "same-origin" });
  const body = (await res.json().catch(() => null)) as { success?: boolean; data?: GharAnswer; message?: string } | null;
  if (!res.ok || !body?.success || !body.data) return { text: body?.message ?? "Something went wrong. Try again." };
  return body.data;
}

/** The shared Ghar bot, answering from the admin's own data. Only on the dashboard, where nothing sits under it. */
export function GharChat() {
  const home = usePathname() === "/admin";
  return home && <Ghar area="admin" answer={ask} tagline="Ask about leads, areas, customers" />;
}
