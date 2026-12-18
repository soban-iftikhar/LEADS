import { cx } from "@/components/ui/cx";
import { formatStamp } from "@/lib/format";
import { DecisionBar } from "./DecisionBar";

type Thread = {
  id: string;
  name: string;
  property: string;
  /** A seller we invited, not a buyer in a campaign. */
  seller?: boolean;
  guess: string;
  confidence: number | null;
  messages: { id: string; mine: boolean; body: string; status: string; at: string }[];
};

/** Right column: the WhatsApp exchange and the decision. */
export function ReplyThread({ t }: { t: Thread }) {
  return (
    <div className="conv">
      <div className="cvh">
        <span className="av g" aria-hidden="true">
          {t.name.slice(0, 1).toUpperCase()}
        </span>
        <div>
          <b>{t.name}</b>
          <span>{t.property}</span>
        </div>
      </div>
      <div className="thread" aria-label="Messages">
        {t.messages.map((m) => (
          <div key={m.id} className={cx("bub", m.mine ? "us" : "them")}>
            {m.body}
            <small>
              {formatStamp(m.at)}
              {m.mine && m.status === "READ" ? " · read" : ""}
            </small>
          </div>
        ))}
      </div>
      <DecisionBar key={t.id} messageId={t.id} guess={t.guess} confidence={t.confidence} seller={t.seller} />
    </div>
  );
}
