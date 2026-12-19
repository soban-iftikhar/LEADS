import { describe, expect, it } from "vitest";
import { FACT_TYPES, floorText, hasFact, type TypedFact } from "./listing-facts";

const facts = (category: string) => (Object.keys(FACT_TYPES) as TypedFact[]).filter((f) => hasFact(category, f));

describe("facts per property type", () => {
  it("asks a plot for none of a building's facts", () => {
    expect(facts("PLOT")).toEqual([]);
  });
  it("asks a house for rooms and storeys, not which floor it is on", () => {
    expect(facts("HOUSE")).toEqual(["bedrooms", "bathrooms", "parkingSpaces", "storeys", "yearBuilt", "furnishing"]);
  });
  it("asks a shop for washrooms but not beds", () => {
    expect(hasFact("COMMERCIAL", "bathrooms")).toBe(true);
    expect(hasFact("COMMERCIAL", "bedrooms")).toBe(false);
  });
});

it("names floors", () => {
  expect([0, 1, 2, 3, 4, 11, 12, 21, 113].map(floorText)).toEqual(["Ground floor", "1st floor", "2nd floor", "3rd floor", "4th floor", "11th floor", "12th floor", "21st floor", "113th floor"]);
});
