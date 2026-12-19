import { describe, expect, it } from "vitest";
import { fieldsFor, splitFields } from "./fields";

const keys = (f: { key: string }[]) => f.map((x) => x.key);

describe("the seller's form", () => {
  it("asks a house for its rooms and garage, a plot for neither", () => {
    expect(keys(fieldsFor("house"))).toEqual(expect.arrayContaining(["bedrooms", "bathrooms", "parkingSpaces", "storeys", "yearBuilt"]));
    expect(keys(fieldsFor("house"))).not.toContain("floor");
    const plot = keys(fieldsFor("residential-plot"));
    expect(plot).toEqual(["subType", "pricePkr", "sizeValue", "localityId", "possession", "installments", "approvedBy", "addressText", "description"]);
  });
  it("needs beds and baths for homes, and calls a shop's washrooms optional", () => {
    expect(fieldsFor("flat").find((f) => f.key === "bedrooms")?.required).toBe(true);
    expect(fieldsFor("shop").find((f) => f.key === "bathrooms")).toMatchObject({ label: "Washrooms", required: false });
  });
  it("puts what the ad left out first", () => {
    const { missing, known } = splitFields(fieldsFor("house"), { subType: "house", pricePkr: "30000000", sizeValue: "5", localityId: "x", bathrooms: "3" });
    expect(keys(known)).toEqual(["subType", "pricePkr", "sizeValue", "localityId", "bathrooms"]);
    expect(keys(missing).slice(0, 2)).toEqual(["bedrooms", "parkingSpaces"]);
  });
});
