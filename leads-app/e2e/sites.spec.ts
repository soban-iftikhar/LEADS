import { expect, test } from "@playwright/test";
import { SITE } from "../playwright.config";
import { loginAsDemo } from "./helpers";

// DR-46: one app, three hosts. Each host only serves its own pages, and sessions don't cross.
test.describe("site split", () => {
  test("the seller promo lives on sell.* and sends sign-up to the panel", async ({ page }) => {
    await page.goto(`${SITE.sell}/`);
    await expect(page.getByRole("link", { name: "List your property" }).first()).toHaveAttribute("href", `${SITE.panel}/signup`);
  });

  test("a panel page on another host is not found", async ({ request }) => {
    for (const url of [`${SITE.buyer}/dashboard`, `${SITE.sell}/dashboard`, `${SITE.sell}/login`, `${SITE.panel}/panel/login`]) {
      expect((await request.get(url, { maxRedirects: 0 })).status(), url).toBe(404);
    }
  });

  test("old /sell/<city>/<area> links move to the seller site root", async ({ request }) => {
    const res = await request.get(`${SITE.sell}/sell/islamabad/g-13`, { maxRedirects: 0 });
    expect(res.status()).toBe(301);
    expect(res.headers().location).toBe(`${SITE.sell}/islamabad/g-13`);
  });

  test("a panel session is not a buyer session", async ({ page, context }) => {
    await loginAsDemo(page);
    const panel = (await context.cookies(SITE.panel)).find((c) => c.name === "leads_p");
    expect(panel).toBeTruthy();
    // host-only: the buyer site never receives it
    expect((await context.cookies(SITE.buyer)).some((c) => c.name.startsWith("leads_"))).toBe(false);
    // and a panel token presented as the buyer cookie is refused by the panel API
    const res = await page.request.get(`${SITE.panel}/api/me`, { headers: { Cookie: `leads_b=${panel?.value}` } });
    expect(res.status()).toBe(401);
  });
});
