import { describe, expect, it } from "vitest";
import { siteForHost, siteOrigin, siteUrl } from "./sites";

describe("sites", () => {
  it("uses the *.localhost dev origins when env is not set", () => {
    expect(siteOrigin("panel")).toBe(new URL(process.env.NEXT_PUBLIC_PANEL_URL || "http://app.localhost:3000").origin);
  });

  it("maps a Host header to its site, and unknown hosts to null", () => {
    for (const s of ["buyer", "sell", "panel"] as const) expect(siteForHost(new URL(siteOrigin(s)).host)).toBe(s);
    expect(siteForHost(new URL(siteOrigin("panel")).host.toUpperCase())).toBe("panel");
    expect(siteForHost("evil.example.com")).toBeNull();
    expect(siteForHost(null)).toBeNull();
  });

  it("builds absolute URLs on a site", () => {
    expect(siteUrl("panel", "/leads/1")).toBe(`${siteOrigin("panel")}/leads/1`);
    expect(siteUrl("buyer", "property/x")).toBe(`${siteOrigin("buyer")}/property/x`);
  });
});
