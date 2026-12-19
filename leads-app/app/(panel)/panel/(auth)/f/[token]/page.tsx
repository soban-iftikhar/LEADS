import type { Metadata } from "next";
import { headers } from "next/headers";
import { SellerForm } from "@/features/seller-form/SellerForm";
import { FormMessage } from "@/features/seller-form/FormMessage";
import { openSellerForm } from "@/server/modules/forms/seller";

// the address is a private key to one seller's form: never indexed, never sent on as a referrer
export const metadata: Metadata = { title: "Your property on LEADS", description: "Add the missing details and we list it for you.", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** WhatsApp and others fetch a link to preview it; that isn't the seller opening it. */
const PREVIEW = /whatsapp|facebookexternalhit|bot|preview|crawler/i;

export default async function SellerFormPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const agent = (await headers()).get("user-agent") ?? "";
  const form = await openSellerForm(token, { seen: !PREVIEW.test(agent) });
  if (form.state !== "open") return <FormMessage state={form.state} />;
  return <SellerForm token={token} title={form.title} initial={form.values} cities={form.cities} areas={form.areas} />;
}
