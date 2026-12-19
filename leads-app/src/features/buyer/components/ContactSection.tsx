import "server-only";
import { Icon } from "@/components/ui/Icon";
import { phoneE164, whatsappHref } from "@/features/buyer/format";
import { TOPICS } from "@/server/modules/buyer/schema";
import { officeDetails, siteContent } from "@/server/modules/site/content";
import { SupportForm } from "./SupportForm";

/** Contact form at the end of the home page: Website > Buyer site > Home Page > CTA, with the office from Header. */
export async function ContactSection() {
  const [c, { cta, chat }] = await Promise.all([officeDetails(), siteContent("home")]);
  return (
    <section className="b-consult" aria-labelledby="contact-title">
      <div className="side">
        <div>
          <h2 id="contact-title">{cta.title}</h2>
          <p>{cta.text}</p>
        </div>
        <ul>
          {cta.points.map((p) => (
            <li key={p.text}>
              <Icon name="check" size={15} strokeWidth={3} />
              {p.text}
            </li>
          ))}
        </ul>
        {(c.phone || c.whatsapp || c.email) && (
          <div className="ways">
            {c.phone && (
              <a href={`tel:${phoneE164(c.phone)}`}>
                <Icon name="phone" size={18} strokeWidth={2.2} />
                {c.phone}
              </a>
            )}
            {c.whatsapp && (
              <a href={whatsappHref(c.whatsapp, chat.message)} target="_blank" rel="noopener noreferrer">
                <Icon name="whatsapp" size={18} strokeWidth={2.2} />
                {c.whatsapp}
              </a>
            )}
            {c.email && (
              <a href={`mailto:${c.email}`}>
                <Icon name="mail" size={18} strokeWidth={2.2} />
                {c.email}
              </a>
            )}
          </div>
        )}
      </div>
      <SupportForm topics={TOPICS} tabs={false} />
    </section>
  );
}
