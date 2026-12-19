import type { CSSProperties } from "react";
import { LogoMark } from "@/components/brand/Logo";
import { palette, type BrandTheme } from "@/lib/brand-theme";

/** A small page in the chosen colours, by day and by night, before anything is saved. */
export function ThemePreview({ theme }: { theme: BrandTheme }) {
  const { light, dark } = palette(theme);
  return (
    <div className="th-p">
      {[
        { name: "Light", tokens: light },
        { name: "Dark", tokens: dark },
      ].map(({ name, tokens }) => (
        <figure key={name}>
          <figcaption>{name}</figcaption>
          <div className="th-page" style={tokens as CSSProperties} aria-hidden="true">
            <div className="bar">
              <LogoMark size={22} />
              <b>leads</b>
              <i>Menu</i>
              <em>Open</em>
            </div>
            <div className="body">
              <strong>
                Homes in <mark>Islamabad</mark>
              </strong>
              <p>10 Marla house, G-13/2</p>
              <span className="link">See all properties</span>
              <div className="row">
                <span className="b1">Main button</span>
                <span className="b2">Dark button</span>
                <span className="chip">Selected</span>
              </div>
            </div>
          </div>
        </figure>
      ))}
    </div>
  );
}
