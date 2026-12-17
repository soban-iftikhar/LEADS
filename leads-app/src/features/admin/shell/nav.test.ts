import { describe, expect, it } from "vitest";
import { ALL_GRANTS } from "@/lib/access/modules";
import { activeItem, ADMIN_NAV, crumbFor, homeFor, navFor } from "./nav";

describe("admin nav", () => {
  it("picks the most specific item", () => {
    expect(activeItem("/admin/listings/review")?.item.label).toBe("Review queue");
    expect(activeItem("/admin/listings")?.item.label).toBe("All listings");
    expect(activeItem("/admin/users")?.item.label).toBe("Users");
    expect(activeItem("/admin/settings")?.item.label).toBe("General");
  });

  it("matches the overview only on /admin itself", () => {
    expect(activeItem("/admin")?.item.label).toBe("Overview");
    expect(activeItem("/admin/unknown")).toBeNull();
  });

  it("names the group and page for the breadcrumb", () => {
    expect(crumbFor("/admin/crawlers/sources")).toEqual({ group: "Crawlers", page: "Sources" });
  });

  it("has eleven groups with unique links", () => {
    expect(ADMIN_NAV).toHaveLength(11);
    const hrefs = ADMIN_NAV.flatMap((g) => g.items.map((i) => i.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).toHaveLength(28); // Properties > Duplicates joined in the duplicate review work
  });

  it("shows only the modules a person may view", () => {
    expect(navFor(ALL_GRANTS)).toEqual(ADMIN_NAV);
    const nav = navFor({ overview: ["view"], campaigns: ["view"] });
    expect(nav.map((g) => g.label)).toEqual(["Dashboards", "Outreach"]);
    expect(nav.flatMap((g) => g.items.map((i) => i.label))).toEqual(["Overview", "Campaigns", "Templates"]);
    expect(navFor({})).toEqual([]);
  });

  it("hides lists of every customer's rows from someone without view all", () => {
    const nav = navFor({ leads: ["view"], campaigns: ["view"] });
    expect(nav.flatMap((g) => g.items.map((i) => i.href))).toEqual(["/admin/outreach/campaigns", "/admin/outreach/templates"]);
    expect(homeFor({ leads: ["view"], campaigns: ["view"] })).toBe("/admin/outreach/campaigns");
    expect(homeFor({})).toBeNull();
  });
});
