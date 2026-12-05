import { describe, expect, it } from "vitest";
import { grantsOf } from "@/lib/admin/access";
import { activeItem, ADMIN_NAV, crumbFor, navFor } from "./nav";

describe("admin nav", () => {
  it("picks the most specific item", () => {
    expect(activeItem("/admin/listings/review")?.item.label).toBe("Review queue");
    expect(activeItem("/admin/listings")?.item.label).toBe("All listings");
    expect(activeItem("/admin/settings/team")?.item.label).toBe("Team");
    expect(activeItem("/admin/settings")?.item.label).toBe("General");
    expect(activeItem("/admin/website/pages")?.item.label).toBe("Pages");
  });

  it("matches the overview only on /admin itself", () => {
    expect(activeItem("/admin")?.item.label).toBe("Overview");
    expect(activeItem("/admin/unknown")).toBeNull();
  });

  it("names the group and page for the breadcrumb", () => {
    expect(crumbFor("/admin/crawlers/sources")).toEqual({ group: "Crawlers", page: "Sources" });
  });

  it("has nine groups with unique links", () => {
    expect(ADMIN_NAV).toHaveLength(9);
    const hrefs = ADMIN_NAV.flatMap((g) => g.items.map((i) => i.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).toHaveLength(27);
  });

  it("shows only the screens a role may open", () => {
    const g = grantsOf({ system: false, permissions: ["website:view", "listings:view"] });
    expect(navFor(g).map((x) => x.label)).toEqual(["Listings", "Website"]);
    expect(navFor("all")).toHaveLength(ADMIN_NAV.length);
    expect(navFor(grantsOf(null))).toEqual([]);
  });
});
