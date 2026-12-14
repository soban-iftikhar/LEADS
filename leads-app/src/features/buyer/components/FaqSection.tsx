"use client";

import { useState } from "react";
import Link from "next/link";
import { FAQ_TOPICS, FAQS, type FaqTopic } from "../faq";

/** FAQs with a topic switch. Every answer stays in the page, so search engines and Ctrl+F find them. */
export function FaqSection() {
  const [topic, setTopic] = useState<FaqTopic>(FAQ_TOPICS[0]!);
  return (
    <section id="faq" className="b-faqgrid" aria-labelledby="faq-title">
      <div className="side">
        <h2 id="faq-title">Questions buyers ask</h2>
        <div className="b-seg" role="group" aria-label="Topic">
          {FAQ_TOPICS.map((t) => (
            <button key={t} type="button" aria-pressed={t === topic} aria-current={t === topic ? "true" : undefined} onClick={() => setTopic(t)}>
              {t}
            </button>
          ))}
        </div>
        <p className="b-muted">
          Didn&apos;t find it?{" "}
          <Link href="/contact" className="b-lnk">
            Ask our team
          </Link>
        </p>
      </div>
      <div className="b-faq">
        {FAQS.map((f) => (
          <details key={f.q} hidden={f.topic !== topic}>
            <summary>
              {f.q}
              <i aria-hidden="true">+</i>
            </summary>
            <p>{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
