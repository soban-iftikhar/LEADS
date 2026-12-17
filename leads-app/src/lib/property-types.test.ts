import { describe, expect, it } from "vitest";
import { parseFilters, toSearch } from "@/features/buyer/query";
import { fitsForm, PROPERTY_TYPES, propertyType, typeFilter, typeOfListing, typesForForm, typesInGroup } from "./property-types";

describe("property types", () => {
  it("has unique slugs, and every group offers several", () => {
    expect(new Set(PROPERTY_TYPES.map((t) => t.slug)).size).toBe(PROPERTY_TYPES.length);
    for (const g of ["residential", "commercial", "land"]) expect(typesInGroup(g).length).toBeGreaterThan(4);
  });

  it("a listing counts as its own type, or its form type's base, or none", () => {
    expect(typeOfListing({ category: "COMMERCIAL", subType: "shop" })?.slug).toBe("shop");
    expect(typeOfListing({ category: "HOUSE", subType: null })?.slug).toBe("house");
    expect(typeOfListing({ category: "FLAT", subType: "shop" })?.slug).toBe("flat"); // a shop is not a flat
    expect(typeOfListing({ category: "PLOT", subType: null })?.slug).toBe("residential-plot");
    expect(typeOfListing({ category: "HOUSE", subType: "villa" })?.slug).toBe("house"); // an old value
    for (const form of ["HOUSE", "FLAT", "PLOT", "COMMERCIAL"]) expect(typesForForm(form).filter((t) => t.base)).toHaveLength(1);
  });

  it("filters find what the counts count", () => {
    expect(typeFilter(propertyType("shop")!)).toEqual({ category: "COMMERCIAL", subType: "shop" });
    const other = typeFilter(propertyType("other-commercial")!);
    expect(other.category).toBe("COMMERCIAL");
    expect(other.OR?.[1]).toEqual({ subType: { notIn: typesForForm("COMMERCIAL").filter((t) => !t.base).map((t) => t.slug) } });
  });

  it("checks a type against the form type", () => {
    expect(fitsForm("penthouse", "FLAT")).toBe(true);
    expect(fitsForm("penthouse", "HOUSE")).toBe(false);
    expect(fitsForm("", "PLOT")).toBe(true);
    expect(typesForForm("PLOT").every((t) => t.group === "land")).toBe(true);
  });

  it("a type in the address sets its group and survives a round trip", () => {
    const f = parseFilters({ sub: "office" });
    expect(f.type).toBe("commercial");
    expect(toSearch(f)).toContain("sub=office");
    expect(parseFilters({ type: "land", sub: "office" }).sub).toBeUndefined();
    expect(parseFilters({ sub: "not-a-type" }).sub).toBeUndefined();
  });
});
