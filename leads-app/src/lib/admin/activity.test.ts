import { describe, expect, it } from "vitest";
import { describeAction, entitiesOf, SECTION_OF } from "./activity";

describe("activity log", () => {
  it("puts each audited table in a section", () => {
    expect(SECTION_OF.portal).toBe("Crawlers");
    expect(entitiesOf("leads").sort()).toEqual(["lead", "leadReport"]);
  });

  it("reads old action names", () => {
    expect(describeAction("listing.reviewed")).toBe("Listing reviewed");
    expect(describeAction("auth.admin_login")).toBe("Auth admin login");
  });
});
