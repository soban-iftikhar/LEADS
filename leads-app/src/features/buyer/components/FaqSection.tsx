"use client";

import { useState } from "react";
import type { Faq } from "../faq";
import { SupportLink } from "./SupportDialog";

/** FAQs with a topic switch. Every answer stays in the page, so search engines and Ctrl+F find them. */
export function FaqSection({ items, text }: { items: Faq[]; text: { title: string; more: string; button: string } }) {
  const topics = [...new Set(items.map((f) => f.topic))];
  const [topic, setTopic] = useState(topics[0]);
  return (
    <section id="faq" className="b-faqgrid" aria-labelledby="faq-title">
      <div className="side">
        <h2 id="faq-title">{text.title}</h2>
        <div className="b-seg" role="group" aria-label="Topic">
          {topics.map((t) => (
            <button key={t} type="button" aria-pressed={t === topic} aria-current={t === topic ? "true" : undefined} onClick={() => setTopic(t)}>
              {t}
            </button>
          ))}
        </div>
        <p className="b-muted">
          {text.more}{" "}
          <SupportLink className="b-lnk">{text.button}</SupportLink>
        </p>
      </div>
      <div className="b-faq">
        {items.map((f) => (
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
