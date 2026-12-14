import type { Metadata } from "next";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/icons";
import { SupportForm } from "@/features/buyer/components/SupportForm";
import { phoneE164, whatsappHref } from "@/features/buyer/format";
import { REASONS, TOPICS } from "@/server/modules/buyer/schema";
import { setting } from "@/server/modules/settings/service";

export const metadata: Metadata = {
  title: "Contact us",
  description: "Ask the LEADS team a question or report a listing. Complaints get a reference straight away and are checked within 48 hours.",
  alternates: { canonical: "/contact" },
};

type Props = { searchParams: Promise<{ tab?: string; ref?: string }> };

/** Contact (DESIGN_GUIDE 8). The channels come from settings; a channel without a value is not shown. */
export default async function ContactPage({ searchParams }: Props) {
  const [{ tab, ref }, c] = await Promise.all([searchParams, setting("site.contact")]);
  const cards: { icon: IconName; title: string; text: string; href?: string }[] = [
    { icon: "whatsapp" as const, title: "WhatsApp", text: c.whatsapp, href: c.whatsapp && whatsappHref(c.whatsapp, "Assalam o alaikum, I have a question about LEADS.") },
    { icon: "phone" as const, title: "Call", text: c.phone, href: c.phone && `tel:${phoneE164(c.phone)}` },
    { icon: "mail" as const, title: "Email", text: c.email, href: c.email && `mailto:${c.email}` },
    { icon: "pin" as const, title: "Office", text: [c.office, c.hours].filter(Boolean).join(" · ") },
  ].filter((x) => x.text);

  return (
    <div className="b-wrap b-pane">
      <section className="b-intro">
        <div className="left">
          <h1 className="b-title">Talk to our team</h1>
        </div>
        <p className="b-lead">Ask about a property, get help with your account, or tell us when a listing is wrong.</p>
      </section>
      <div className="b-cgrid">
        <SupportForm complaint={tab === "complaint"} listingRef={typeof ref === "string" ? ref.slice(0, 20) : ""} topics={TOPICS} reasons={REASONS} />
        <div className="b-stack">
          {cards.map((x) => {
            const body = (
              <>
                <span className="b-ti">
                  <Icon name={x.icon} size={20} strokeWidth={2.2} />
                </span>
                <span>
                  <b>{x.title}</b>
                  <span>{x.text}</span>
                </span>
              </>
            );
            return x.href ? (
              <a key={x.title} className="b-ccard" href={x.href} {...(x.icon === "whatsapp" ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                {body}
              </a>
            ) : (
              <div key={x.title} className="b-ccard">
                {body}
              </div>
            );
          })}
          <div className="b-box">
            <b>How we handle complaints</b>
            <ol>
              <li>You get a reference number straight away.</li>
              <li>We check the listing within 48 hours.</li>
              <li>Wrong listings are paused or removed, and we tell you.</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
