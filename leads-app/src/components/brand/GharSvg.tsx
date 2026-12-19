import { useId, type Ref } from "react";

/**
 * Ghar, the LEADS helper: a little ghost wearing a tiny house roof as a cap.
 * The class names (fl, shd, smk, ping, cup, look, eo, eye, eh, ec, m-smile, m-o, zz) are the hooks the
 * site stylesheets animate for moods: talk, sleep, shock, shy, happy, unread. Keep them when redrawing.
 *
 * pose "float": the corner button and the chat header. pose "desk": leaning on a ledge with both paws,
 * the lower half hidden behind it (GharPerch), whose right paw lifts to wave hello.
 */
const INK = "var(--mark)";
const BODY = "#FFFFFF";
const SHADE = "#B9C8FF";
const BLUSH = "#FF7A6B";

const BODY_PATH = "M24 66a36 36 0 0 1 72 0v38a9 8 0 0 1-18 0a9 8 0 0 1-18 0a9 8 0 0 1-18 0a9 8 0 0 1-18 0z";

/** Everything above the hem: body, roof cap, face. Drawn in the float pose's coordinates. */
function Ghost({ lookRef }: { lookRef?: Ref<SVGGElement> }) {
  return (
    <>
      <path d={BODY_PATH} style={{ fill: BODY, stroke: INK, strokeWidth: 4.5, strokeLinejoin: "round" }} />
      <path d="M86 48q8 16 5 50" style={{ fill: "none", stroke: SHADE, strokeWidth: 5, strokeLinecap: "round", opacity: 0.75 }} />
      <path d="M38 50q4-8 11-12" style={{ fill: "none", stroke: SHADE, strokeWidth: 3.2, strokeLinecap: "round", opacity: 0.5 }} />

      {/* the roof cap, worn at a jaunty angle */}
      <g transform="rotate(-12 60 32)">
        <g className="hat">
          <g style={{ fill: "var(--line-2)" }}>
            <circle className="smk" cx="74" cy="8" r="3.2" />
            <circle className="smk" cx="74" cy="8" r="3.2" />
            <circle className="smk" cx="74" cy="8" r="3.2" />
          </g>
          <rect x="70" y="15" width="8" height="13" rx="2" style={{ fill: BODY, stroke: INK, strokeWidth: 3.4 }} />
          <rect x="68" y="12" width="12" height="4" rx="1.6" style={{ fill: INK }} />
          <circle className="ping" cx="60" cy="22" r="9" style={{ fill: "none", stroke: "var(--m)", strokeWidth: 3 }} />
          <path d="M36 35 60 13l24 22z" style={{ fill: "var(--m)", stroke: INK, strokeWidth: 4.2, strokeLinejoin: "round" }} />
          <path d="M47 27h26" style={{ stroke: INK, strokeWidth: 2.2, strokeLinecap: "round", opacity: 0.22 }} />
          <path d="M43 31 56 19" style={{ stroke: "white", strokeWidth: 3, strokeLinecap: "round", opacity: 0.55 }} />
        </g>
      </g>

      {/* rosy cheeks */}
      <ellipse cx="37.5" cy="76" rx="5.6" ry="3.3" style={{ fill: BLUSH, opacity: 0.42 }} />
      <ellipse cx="82.5" cy="76" rx="5.6" ry="3.3" style={{ fill: BLUSH, opacity: 0.42 }} />

      <g className="look" ref={lookRef}>
        <g className="eo">
          <g className="eye">
            <ellipse cx="47" cy="66" rx="6" ry="7.6" style={{ fill: INK }} />
            <circle cx="49.4" cy="62.8" r="2.4" style={{ fill: "white" }} />
            <circle cx="45" cy="69.6" r="1.1" style={{ fill: "white" }} />
          </g>
          <g className="eye">
            <ellipse cx="73" cy="66" rx="6" ry="7.6" style={{ fill: INK }} />
            <circle cx="75.4" cy="62.8" r="2.4" style={{ fill: "white" }} />
            <circle cx="71" cy="69.6" r="1.1" style={{ fill: "white" }} />
          </g>
        </g>
        <g className="eh" style={{ fill: "none", stroke: INK, strokeWidth: 3.4, strokeLinecap: "round" }}>
          <path d="M41 68q6-8 12 0M67 68q6-8 12 0" />
        </g>
      </g>
      <g className="ec" style={{ fill: "none", stroke: INK, strokeWidth: 3.4, strokeLinecap: "round" }}>
        <path d="M41 65q6 5.5 12 0M67 65q6 5.5 12 0" />
      </g>
      <path className="m-smile" d="M54.5 76q2.75 3.2 5.5 0q2.75 3.2 5.5 0" style={{ fill: "none", stroke: INK, strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round" }} />
      <ellipse className="m-o" cx="60" cy="78" rx="2.8" ry="3.3" style={{ fill: INK }} />
      <g className="zz" style={{ font: "800 14px var(--font-sans)", fill: "var(--ink)" }}>
        <text x="100" y="36">z</text>
        <text x="107" y="26">z</text>
      </g>
    </>
  );
}

type Props = { lookRef?: Ref<SVGGElement>; className?: string; pose?: "float" | "desk" };

export function GharSvg({ lookRef, className, pose = "float" }: Props) {
  const clip = `gd${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  if (pose === "desk") {
    return (
      <svg className={`ghar desk ${className ?? ""}`} viewBox="0 4 132 94" aria-hidden="true">
        <defs>
          <clipPath id={clip}>
            <rect x="-20" y="-40" width="172" height="128" />
          </clipPath>
        </defs>
        <rect className="gp-desk" x="10" y="88" width="112" height="7" rx="3.5" />
        {/* everything below the ledge is hidden, so he seems to stand behind it */}
        <g clipPath={`url(#${clip})`}>
          <g className="gp-rise">
            <g className="fl">
              <g transform="translate(6 0)">
                <Ghost lookRef={lookRef} />
              </g>
            </g>
          </g>
        </g>
        <g className="gp-paws" style={{ fill: BODY, stroke: INK, strokeWidth: 3.4 }}>
          <ellipse className="gp-pl" cx="46" cy="87.5" rx="9" ry="5.2" />
          <ellipse className="gp-pr" cx="86" cy="87.5" rx="9" ry="5.2" />
        </g>
      </svg>
    );
  }
  return (
    <svg className={`ghar ${className ?? ""}`} viewBox="0 0 120 124" aria-hidden="true">
      <ellipse className="shd" cx="60" cy="119" rx="24" ry="4" style={{ fill: "var(--hard)" }} />
      <g className="fl">
        {/* little arms, tucked behind the body */}
        <ellipse className="cup" cx="22" cy="86" rx="8" ry="5.5" style={{ fill: BODY, stroke: INK, strokeWidth: 4 }} />
        <ellipse className="cup" cx="98" cy="86" rx="8" ry="5.5" style={{ fill: BODY, stroke: INK, strokeWidth: 4 }} />
        <Ghost lookRef={lookRef} />
      </g>
    </svg>
  );
}
