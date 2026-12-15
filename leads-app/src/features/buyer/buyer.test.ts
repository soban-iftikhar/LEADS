import { describe, expect, it } from "vitest";
import { benchScale, benchText } from "./benchmark";
import { CATEGORY, SIZE_UNIT } from "@/lib/labels";
import { CATEGORIES, entryOf, entryPath } from "./catalog";
import { SITE } from "@/lib/site-content/pages";
import { faqLd } from "./faq";
import { perMarlaText, sizeText, slotText } from "./format";
import { UNITS, parseFilters, toSearch } from "./query";
import { propertyLd, propertyTitle, soldLongAgo } from "./seo";
import type { PropertyDetail } from "./types";

describe("readable search addresses", () => {
  it("maps segments to a group or type and back", () => {
    expect(entryOf("houses")).toEqual({ type: "residential", kind: "house" });
    expect(entryOf("house")).toEqual({ type: "residential", kind: "house" });
    expect(entryOf("castles")).toBeNull();
    expect(entryPath("islamabad", { type: "residential", kind: "flat" })).toBe("/islamabad/flats");
    expect(entryPath("islamabad", {})).toBe("/islamabad");
  });
  it("uses the group's address when the group is a single type", () => {
    expect(entryOf("plots")).toEqual({ type: "land", kind: undefined });
    expect(entryPath("islamabad", { type: "land", kind: "plot" })).toBe("/islamabad/land");
  });
});

describe("filters", () => {
  it("offers exactly the types of the listing form", () => {
    expect(CATEGORIES.flatMap((c) => c.kinds.map((k) => k.value)).sort()).toEqual(Object.keys(CATEGORY).sort());
    expect(Object.keys(UNITS).sort()).toEqual(Object.keys(SIZE_UNIT).map((u) => u.toLowerCase()).sort());
  });
  it("drops what does not fit the type, and filters that are gone", () => {
    expect(toSearch(parseFilters({ type: "land", kind: "plot", beds: "3", papers: "registry" }))).toBe("type=land");
    expect(toSearch(parseFilters({ type: "commercial", beds: "2", baths: "1" }))).toBe("type=commercial&baths=1");
    expect(toSearch(parseFilters({ beds: "2" }))).toBe("");
    expect(toSearch(parseFilters({ type: "land", kind: "house" }))).toBe("type=land");
    expect(toSearch(parseFilters({ kind: "flat", beds: "2", size_min: "250", unit: "sqyd" }))).toBe("type=residential&kind=flat&size_min=250&unit=sqyd&beds=2");
  });
});

describe("sizes", () => {
  it("shows the size as entered and compares it in marla", () => {
    const s = (sizeValue: number, sizeUnit: string, sizeSqft: number) => ({ sizeValue, sizeUnit, sizeSqft });
    expect(sizeText(s(250, "SQYD", 2250))).toBe("250 sq yd");
    expect(sizeText(s(1, "KANAL", 4500))).toBe("1 Kanal");
    expect(perMarlaText(10_000_000, s(250, "SQYD", 2250))).toBe("10.0 Lac / marla");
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
  const questions = SITE.questions.sections.list.fields.items.value;
  expect(faqLd(questions).mainEntity).toHaveLength(questions.length);
  expect(slotText("14:00")).toBe("2 pm");
  expect(slotText("10:00")).toBe("10 am");
});
