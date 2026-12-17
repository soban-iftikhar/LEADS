import { describe, expect, it } from "vitest";
import { themeCookieDomain } from "./theme";

describe("themeCookieDomain", () => {
  it("shares the choice across subdomains of one domain", () => {
    expect(themeCookieDomain(["leads.pk", "sell.leads.pk", "app.leads.pk"])).toBe("leads.pk");
    expect(themeCookieDomain(["www.leads.pk:443", "sell.leads.pk", "app.leads.pk"])).toBe("leads.pk");
  });

  it("keeps it per site where browsers refuse a shared cookie", () => {
    expect(themeCookieDomain(["leads-pk.vercel.app", "leads-pk-sell.vercel.app", "leads-pk-app.vercel.app"])).toBeNull();
    expect(themeCookieDomain(["leads.localhost", "sell.localhost", "app.localhost"])).toBeNull();
    expect(themeCookieDomain(["leads.pk", "sell.example.com", "app.leads.pk"])).toBeNull();
  });
});
