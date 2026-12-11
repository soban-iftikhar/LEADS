import { describe, expect, it } from "vitest";
import { ALL_GRANTS, can, defaultGrants, MODULE_KEYS, MODULES, normalizeGrants, scopeOf } from "./modules";

describe("normalizeGrants", () => {
  it("drops unknown modules and actions a module doesn't have", () => {
    expect(normalizeGrants("STAFF", { nope: ["view"], market: ["view", "delete", "fly"] })).toEqual({ market: ["view"] });
  });

  it("adds view wherever another action is on", () => {
    expect(normalizeGrants("STAFF", { campaigns: ["run"] })).toEqual({ campaigns: ["view", "run"] });
  });

  it("caps owners, agents and agencies: own rows only, no staff modules", () => {
    for (const kind of ["OWNER", "AGENT", "AGENCY"] as const) {
      const g = normalizeGrants(kind, { leads: ["view", "viewAll", "update"], market: ["view"], users: ["view", "managePermissions"] });
      expect(g).toEqual({ leads: ["view", "update"] });
      expect(scopeOf(g, "leads")).toBe("own");
    }
  });

  it("lets staff hold view all", () => {
    const g = normalizeGrants("STAFF", { leads: ["viewAll"] });
    expect(g).toEqual({ leads: ["view", "viewAll"] });
    expect(scopeOf(g, "leads")).toBe("all");
  });
});

describe("scope", () => {
  it("is own for an ownable module without view all", () => {
    expect(scopeOf({ listings: ["view"] }, "listings")).toBe("own");
  });

  it("is all for modules that have no owner", () => {
    expect(scopeOf({ market: ["view"] }, "market")).toBe("all");
  });
});

describe("defaults", () => {
  it("customers start with their own screens only", () => {
    const g = defaultGrants("OWNER");
    expect(can(g, "leads", "view")).toBe(true);
    expect(can(g, "leads", "viewAll")).toBe(false);
    expect(Object.keys(g).every((m) => MODULES[m as keyof typeof MODULES].ownable)).toBe(true);
    expect(normalizeGrants("OWNER", g)).toEqual(g);
  });

  it("staff start without users, settings and audit", () => {
    const g = defaultGrants("STAFF");
    expect(g.users).toBeUndefined();
    expect(g.settings).toBeUndefined();
    expect(g.audit).toBeUndefined();
    expect(can(g, "campaigns", "run")).toBe(true);
  });

  it("the super admin set holds every action of every module", () => {
    for (const m of MODULE_KEYS) expect(ALL_GRANTS[m]).toEqual(MODULES[m].actions);
  });
});
