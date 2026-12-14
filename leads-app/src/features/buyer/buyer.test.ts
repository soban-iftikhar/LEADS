import { describe, expect, it } from "vitest";
import { benchScale, benchText } from "./benchmark";
import { entryOf, entryPath } from "./catalog";
import { FAQS, faqLd } from "./faq";
import { slotText } from "./format";
import { propertyLd, propertyTitle, soldLongAgo } from "./seo";
import type { PropertyDetail } from "./types";

describe("readable search addresses", () => {
  it("maps segments to a group or type and back", () => {
    expect(entryOf("houses")).toEqual({ type: "residential", kind: "house" });
    expect(entryOf("house")).toEqual({ type: "residential", kind: "house" });
    expect(entryOf("plots")).toEqual({ type: "land", kind: undefined });
    expect(entryOf("castles")).toBeNull();
    expect(entryPath("islamabad", { type: "residential", kind: "upper-portion" })).toBe("/islamabad/upper-portions");
    expect(entryPath("islamabad", {})).toBe("/islamabad");
  });
});

describe("price comparison", () => {
  it("words the difference", () => {
    expect(benchText({ area: "G-13", diffPct: -12 })).toBe("About 12% below the G-13 median.");
    expect(benchText({ area: "G-13", diffPct: 1 })).toBe("About the same as the G-13 median.");
  });
  it("keeps every mark on the bar", () => {
    const at = benchScale({ p25Lac: 40, p75Lac: 60, medianLac: 50, thisLac: 90 });
    expect(at(40)).toBe(8);
    expect(at(90)).toBe(92);
    expect(benchScale({ p25Lac: 5, p75Lac: 5, medianLac: 5, thisLac: 5 })(5)).toBe(50);
  });
});

const p = {
  slug: "x", h1: "1 Kanal house for sale in DHA Phase 2", title: "1 Kanal house", status: "SOLD", soldAt: "2026-11-01T00:00:00Z", price: 98_000_000,
  description: "", address: "Street 3, DHA Phase 2, Islamabad", category: "residential", categoryLabel: "Residential",
  city: { id: "1", name: "Islamabad", slug: "islamabad" }, lat: 33.5, lng: 73.1, exactPin: false, images: [], publishedAt: null,
} as unknown as PropertyDetail;

describe("property seo", () => {
  it("keeps titles within 60 characters", () => {
    expect(propertyTitle(p)).toBe("1 Kanal house for sale in DHA Phase 2 | LEADS");
    expect(propertyTitle({ ...p, h1: `${p.h1} with a very long locality name` })).toBe("1 Kanal house | LEADS");
  });
  it("drops sold pages from the index after 30 days", () => {
    expect(soldLongAgo(p, new Date("2026-11-20"))).toBe(false);
    expect(soldLongAgo(p, new Date("2026-12-14"))).toBe(true);
  });
  it("leaves out a position that is only the area centre", () => {
    expect(JSON.stringify(propertyLd(p, "https://leads.pk"))).not.toContain("GeoCoordinates");
    expect(JSON.stringify(propertyLd({ ...p, exactPin: true }, "https://leads.pk"))).toContain("GeoCoordinates");
  });
});

it("uses the same questions for the page and its structured data", () => {
  expect(faqLd(FAQS).mainEntity).toHaveLength(FAQS.length);
  expect(slotText("14:00")).toBe("2 pm");
  expect(slotText("10:00")).toBe("10 am");
});
