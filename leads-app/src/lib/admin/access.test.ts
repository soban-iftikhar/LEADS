import { describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, allows, grantsOf, homeFor, isPermission, moduleForPath, moduleForResource, normalizeGrants } from "./access";
import { ADMIN_NAV } from "@/features/admin/shell/nav";

describe("admin access", () => {
  it("super admin has every grant, a missing role has none", () => {
    expect(allows(grantsOf({ system: true, permissions: [] }), "team:delete")).toBe(true);
    expect(allows(grantsOf(null), "overview:view")).toBe(false);
  });

  it("a custom role has exactly its grants, unknown strings ignored", () => {
    const g = grantsOf({ system: false, permissions: ["website:edit", "website:view", "nonsense:view"] });
    expect(allows(g, "website:edit")).toBe(true);
    expect(allows(g, "website:delete")).toBe(false);
    expect(allows(g, "team:view")).toBe(false);
  });

  it("normalize adds view for any other grant and drops actions a module does not have", () => {
    expect(normalizeGrants(["website:edit", "overview:delete", "x:y"])).toEqual(["website:view", "website:edit"]);
  });

  it("every module action pair is a valid permission", () => {
    expect(ALL_PERMISSIONS.every(isPermission)).toBe(true);
    expect(ALL_PERMISSIONS).toContain("team:create");
    expect(isPermission("overview:edit")).toBe(false);
  });

  it("maps paths to modules, longest prefix first", () => {
    expect(moduleForPath("/admin")).toBe("overview");
    expect(moduleForPath("/admin/settings/team")).toBe("team");
    expect(moduleForPath("/admin/settings/roles/abc")).toBe("team");
    expect(moduleForPath("/admin/settings/keys")).toBe("settings");
    expect(moduleForPath("/admin/website/pages?tab=all")).toBe("website");
    expect(moduleForPath("/admin/listings/review")).toBe("listings");
    expect(moduleForPath("/admin/settingsx")).toBe("overview");
  });

  it("every menu link belongs to a module", () => {
    for (const g of ADMIN_NAV) for (const it of g.items) expect(moduleForPath(it.href)).toBeTruthy();
    expect(moduleForResource("pages")).toBe("website");
    expect(moduleForResource("nope")).toBeNull();
  });

  it("home is the first menu item the member may open", () => {
    const hrefs = ADMIN_NAV.flatMap((g) => g.items.map((i) => i.href));
    expect(homeFor(grantsOf({ system: false, permissions: ["website:view"] }), hrefs)).toMatch(/^\/admin\/website/);
    expect(homeFor(grantsOf({ system: false, permissions: [] }), hrefs)).toBeNull();
  });
});
