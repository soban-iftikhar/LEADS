import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoutLink } from "@/components/auth/LogoutLink";
import { currentAuth } from "@/server/auth/current";
import { requireCustomer } from "@/server/pages";

export const metadata: Metadata = { title: "Waiting for approval", robots: { index: false } };

/** Agents and agencies wait here until our team has checked their details (DR-48). */
export default async function WaitingPage() {
  const { me } = await requireCustomer("/waiting");
  if ((await currentAuth())?.user.status !== "PENDING_APPROVAL") redirect("/");
  const agency = me.customer.kind === "AGENCY";
  return (
    <div className="fcard">
      <div className="view">
        <h1 className="ttl">We&apos;re checking your account.</h1>
        <p className="sub">
          Our team looks at every {agency ? "agency" : "agent"} before they can list. We&apos;ll email <b style={{ color: "var(--ink)" }}>{me.user.email}</b> when you&apos;re in.
        </p>
        <dl className="facts">
          <div>
            <dt>{agency ? "Agency" : "Name"}</dt>
            <dd>{me.customer.displayName}</dd>
          </div>
          <div>
            <dt>WhatsApp</dt>
            <dd className="mono">{me.user.phoneMasked}</dd>
          </div>
          {me.customer.office && (
            <div>
              <dt>Office</dt>
              <dd>{me.customer.office.officeAddress || "Not added yet"}</dd>
            </div>
          )}
        </dl>
        <Link href="/settings" className="btn full" style={{ marginTop: 24 }}>
          Change my details
        </Link>
        <p className="foot">
          <LogoutLink />
        </p>
      </div>
    </div>
  );
}
