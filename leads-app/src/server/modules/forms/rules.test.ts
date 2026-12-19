import { describe, expect, it } from "vitest";
import { factLines, valuesFromAd, type Ad } from "./rules";
import { sellerFormSchema } from "./schema";

const AD: Ad = { title: "5 marla house", description: null, category: "house", pricePkr: BigInt(15_000_000), sizeValue: 5, sizeUnit: "marla", sizeSqft: 1125, regionId: "r", localityId: null, bedrooms: 0, bathrooms: 2, zameenFloors: null, floorLevel: 3, builtYear: null, isFurnished: null, amenities: ["corner-plot"] };

describe("what the form starts with", () => {
  it("keeps what the ad says and leaves the rest empty", () => {
    expect(valuesFromAd(AD)).toMatchObject({ subType: "house", pricePkr: "15000000", sizeValue: "5", sizeUnit: "MARLA", bathrooms: "2", isCorner: "yes", localityId: "" });
    // 0 beds is a portal's "not said", and a house has no floor it is on
    expect(valuesFromAd(AD)).toMatchObject({ bedrooms: "", floor: "", yearBuilt: "" });
  });
  it("gives a plot no rooms, even when the ad has them", () => {
    expect(valuesFromAd({ ...AD, category: "residential_plot", bedrooms: 3 })).toMatchObject({ subType: "residential-plot", bedrooms: "", bathrooms: "" });
  });
});

describe("what a seller may send", () => {
  const good = { subType: "house", pricePkr: "15000000", sizeValue: "5", sizeUnit: "MARLA", localityId: "0197d9a0-0000-7000-8000-000000000001", bedrooms: "3", bathrooms: "2", agree: "yes" };
  const problems = (v: object) => sellerFormSchema.safeParse(v).error?.issues.map((i) => i.path[0]) ?? [];
  it("needs beds and baths for a home, not for a plot", () => {
    expect(problems(good)).toEqual([]);
    expect(problems({ ...good, bedrooms: "", bathrooms: "" })).toEqual(["bedrooms", "bathrooms"]);
    expect(problems({ ...good, subType: "residential-plot", bedrooms: "", bathrooms: "" })).toEqual([]);
  });
  it("needs their consent and a floor the building has", () => {
    expect(problems({ ...good, agree: "" })).toEqual(["agree"]);
    expect(problems({ ...good, subType: "flat", floor: "9", totalFloors: "4" })).toEqual(["floor"]);
  });
});

it("tells the AI only what was filled in and fits the property", () => {
  const none = { subType: "house", bedrooms: null, bathrooms: null, parkingSpaces: null, storeys: null, possession: null, installments: null };
  expect(factLines({ ...none, bedrooms: 1, parkingSpaces: 2, possession: true })).toEqual(["1 bedroom", "parking for 2 cars", "ready for possession"]);
  expect(factLines({ ...none, subType: "residential-plot", bedrooms: 4 })).toEqual([]);
});
