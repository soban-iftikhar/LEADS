import { describe, expect, it } from "vitest";
import { ALL_GRANTS, applyGrants, can, defaultGrants, MODULE_KEYS, MODULES, canInConsole, needsPhoneFor, normalizeGrants, scopeOf } from "./modules";

describe("normalizeGrants", () => {
  it("drops unknown modules and actions a module doesn't have", () => {
    expect(normalizeGrants({ nope: ["view"], market: ["view", "delete", "fly"] })).toEqual({ market: ["view"] });
  });

  it("adds view wherever another action is on", () => {
    expect(normalizeGrants({ campaigns: ["run"] })).toEqual({ campaigns: ["view", "run"] });
  });

  it("keeps any action an admin switched on, for any user type", () => {
    expect(normalizeGrants({ leads: ["viewAll", "delete"], users: ["managePermissions"] })).toEqual({ leads: ["view", "viewAll", "delete"], users: ["view", "managePermissions"] });
  });

  it("lets staff hold view all", () => {
    const g = normalizeGrants({ leads: ["viewAll"] });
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
    expect(normalizeGrants(g)).toEqual(g);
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

describe("applyGrants", () => {
  const actor = { users: ["view", "managePermissions"], leads: ["view", "update"] } as const;

  it("only switches what the person saving holds", () => {
    expect(applyGrants(actor, {}, { leads: ["view", "update", "export"], settings: ["view", "update"] })).toEqual({ leads: ["view", "update"] });
  });

  it("leaves what they don't hold as it was", () => {
    expect(applyGrants(actor, { settings: ["view"], leads: ["view", "update", "export"] }, {})).toEqual({ settings: ["view"], leads: ["export"] });
  });

  it("lets the super admin change everything", () => {
    expect(applyGrants(ALL_GRANTS, { settings: ["view"] }, { market: ["view"] })).toEqual({ market: ["view"] });
  });
});

describe("canInConsole", () => {
  it("never lets a customer's own screens open everyone's rows", () => {
    const own = defaultGrants("AGENCY");
    for (const p of ["overview:view", "listings:view", "listings:update", "packages:create", "leads:view", "leads:export", "reports:view", "profile:update"] as const) expect(canInConsole("AGENCY", own, p)).toBe(false);
  });

  it("opens what an admin switched on, view all first", () => {
    expect(canInConsole("AGENT", { buyers: ["view"] }, "buyers:view")).toBe(true);
    expect(canInConsole("AGENT", { listings: ["view", "viewAll", "update"] }, "listings:update")).toBe(true);
    expect(canInConsole("AGENT", { listings: ["view", "viewAll"] }, "listings:update")).toBe(false);
  });
});

describe("needsPhoneFor", () => {
  it("lets a customer without a verified number look around and manage their profile", () => {
    expect(needsPhoneFor("OWNER", false, "listings:view")).toBe(false);
    expect(needsPhoneFor("AGENCY", false, "leads:export")).toBe(false);
    expect(needsPhoneFor("AGENT", false, "profile:update")).toBe(false);
  });
  it("asks for the number before anything that creates or changes something", () => {
    expect(needsPhoneFor("OWNER", false, "listings:create")).toBe(true);
    expect(needsPhoneFor("AGENCY", false, "packages:create")).toBe(true);
    expect(needsPhoneFor("AGENT", false, "leads:update")).toBe(true);
  });
  it("never asks staff, or anyone already verified", () => {
    expect(needsPhoneFor("STAFF", false, "listings:create")).toBe(false);
    expect(needsPhoneFor("OWNER", true, "listings:create")).toBe(false);
  });
});
