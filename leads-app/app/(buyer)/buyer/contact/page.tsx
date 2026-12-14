import type { Metadata } from "next";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/icons";
import { SupportForm } from "@/features/buyer/components/SupportForm";
import { phoneE164, whatsappHref } from "@/features/buyer/format";
import { REASONS, TOPICS } from "@/server/modules/buyer/schema";
import { officeDetails, siteContent } from "@/server/modules/site/content";

export async function generateMetadata(): Promise<Metadata> {
  const { seo } = await siteContent("contact");
  return { title: seo.title, description: seo.description, alternates: { canonical: "/contact" } };
}

type Props = { searchParams: Promise<{ tab?: string; ref?: string }> };

/** Contact (DESIGN_GUIDE 8). The channels come from settings; a channel without a value is not shown. */
export default async function ContactPage({ searchParams }: Props) {
  const [{ tab, ref }, c, { hero, channels, complaints }, { chat }] = await Promise.all([searchParams, officeDetails(), siteContent("contact"), siteContent("home")]);
  const cards: { icon: IconName; title: string; text: string; href?: string }[] = [
    { icon: "whatsapp" as const, title: channels.whatsapp, text: c.whatsapp, href: c.whatsapp && whatsappHref(c.whatsapp, chat.message) },
    { icon: "phone" as const, title: channels.phone, text: c.phone, href: c.phone && `tel:${phoneE164(c.phone)}` },
    { icon: "mail" as const, title: channels.email, text: c.email, href: c.email && `mailto:${c.email}` },
    { icon: "pin" as const, title: channels.office, text: [c.office, c.hours].filter(Boolean).join(" · ") },
  ].filter((x) => x.text);

  return (
    <div className="b-wrap b-pane">
      <section className="b-intro">
        <div className="left">
          <h1 className="b-title">{hero.title}</h1>
        </div>
        <p className="b-lead">{hero.text}</p>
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
              <a key={x.icon} className="b-ccard" href={x.href} {...(x.icon === "whatsapp" ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                {body}
              </a>
            ) : (
              <div key={x.icon} className="b-ccard">
                {body}
              </div>
            );
          })}
          {complaints.show && (
            <div className="b-box">
              <b>{complaints.title}</b>
              <ol>
                {complaints.items.map((x) => (
                  <li key={x.text}>{x.text}</li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
