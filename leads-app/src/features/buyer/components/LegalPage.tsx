import { articleBlocks } from "../article";
import { LEGAL_UPDATED, type LegalDoc } from "../legal";

/** Privacy Policy and Terms and Conditions: the blog article layout without a cover. */
export function LegalPage({ doc }: { doc: LegalDoc }) {
  return (
    <div className="b-wrap b-pane">
      <article className="b-article b-legal">
        <header>
          <span className="b-eyebrow">
            <i />
            Last updated {LEGAL_UPDATED}
          </span>
          <h1 className="b-title">{doc.title}</h1>
          <p className="b-lead">{doc.intro}</p>
        </header>
        <div className="body">
          {articleBlocks(doc.body).map((b, i) => {
            if (b.kind === "ul")
              return (
                <ul key={i}>
                  {b.items.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              );
            return b.kind === "h2" ? <h2 key={i}>{b.text}</h2> : <p key={i}>{b.text}</p>;
          })}
        </div>
      </article>
    </div>
  );
}
