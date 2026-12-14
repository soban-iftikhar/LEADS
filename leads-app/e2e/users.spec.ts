import { expect, test, type Browser } from "@playwright/test";
import { SITE } from "../playwright.config";
import { loginAsAdmin } from "./helpers";

/** Signs up through the real API in its own browser, so the admin's session stays untouched. */
async function signUp(browser: Browser, kind: "AGENT" | "AGENCY", name: string): Promise<string> {
  const email = `e2e${Date.now()}@example.test`;
  const ctx = await browser.newContext();
  const r = await ctx.request.post(`${SITE.panel}/api/auth/register`, {
    headers: { Origin: SITE.panel },
    data: { kind, displayName: name, contactPerson: "Test Person", email, password: "password1", acceptTerms: true },
  });
  expect(r.status()).toBe(201);
  await ctx.close();
  return email;
}

test.describe("users", () => {
  test.setTimeout(90_000);

  test("disable asks first, a disabled user can't log in, undo enables", async ({ page, browser }) => {
    await loginAsAdmin(page, "/admin/users?q=naveed.owner");
    const row = page.locator("tbody tr").first();
    await row.getByRole("button", { name: "Disable" }).click();
    const confirm = page.getByRole("alertdialog", { name: /Disable Naveed Butt/ });
    await expect(confirm).toContainText("Nothing is deleted");
    await confirm.getByRole("button", { name: "Disable" }).click();
    await expect(page.getByRole("status").getByText("User disabled")).toBeVisible();
    await expect(row).toContainText("Disabled");

    const ctx = await browser.newContext();
    const r = await ctx.request.post(`${SITE.panel}/api/auth/login`, { headers: { Origin: SITE.panel }, data: { email: "naveed.owner@example.test", password: "password1", remember: false } });
    expect(r.ok()).toBe(false);
    await ctx.close();

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("status").getByText("User enabled")).toBeVisible();
    await expect(row).toContainText("Active");
  });

  test("a new agency waits, is reviewed and approved", async ({ page, browser }) => {
    const name = `Test Estate ${Date.now()}`;
    const email = await signUp(browser, "AGENCY", name);
    await loginAsAdmin(page, `/admin/users?q=${email}`);
    const row = page.locator("tbody tr").first();
    await expect(row).toContainText("Waiting for approval");
    await row.getByRole("button", { name: "Review" }).click();
    const dialog = page.getByRole("dialog", { name });
    await expect(dialog).toContainText("Test Person");
    await dialog.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByRole("status").getByText(`${name} approved`)).toBeVisible();
    await expect(row).toContainText("Active");
  });

  test("adding staff shows the login once; permissions save and stay", async ({ page }) => {
    await loginAsAdmin(page, "/admin/users");
    await page.getByRole("button", { name: "Add user" }).click();
    const drawer = page.getByRole("dialog", { name: "Add user" });
    const email = `ops${Date.now()}@example.test`;
    await drawer.getByLabel("Type").selectOption("AGENCY");
    await expect(drawer.getByLabel("Office address")).toBeVisible();
    await drawer.getByLabel("Type").selectOption("STAFF");
    await expect(drawer.getByLabel("Office address")).toHaveCount(0);
    await drawer.getByLabel("Full name").fill("Test Operator");
    await drawer.getByLabel("Email").fill(email);
    await drawer.getByRole("button", { name: "Add user" }).click();
    const reveal = page.getByRole("dialog", { name: `Login for ${email}` });
    await expect(reveal).toContainText("One-time password");
    await reveal.getByRole("button", { name: "Done" }).click();

    await page.goto(`/admin/users?q=${email}`);
    const row = page.locator("tbody tr").first();
    const open = () => row.getByRole("button", { name: "Permissions" }).click();
    const dialog = page.getByRole("dialog", { name: /Permissions/ });
    await open();
    await expect(dialog.getByRole("switch", { name: "Campaigns" })).toHaveAttribute("aria-checked", "true");
    await dialog.getByRole("switch", { name: "Campaigns" }).click();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status").getByText("Permissions of Test Operator saved")).toBeVisible();
    await open();
    await expect(dialog.getByRole("switch", { name: "Campaigns" })).toHaveAttribute("aria-checked", "false");
  });

  test("the super admin is never listed, and you can't change yourself", async ({ page }) => {
    await loginAsAdmin(page, "/admin/users?filter=staff&q=admin@leads.pk");
    const me = page.locator("tbody tr", { hasText: "(you)" });
    await expect(me).toHaveCount(1);
    await expect(me.getByRole("button", { name: "Disable" })).toHaveCount(0);
    await expect(me.getByRole("button", { name: "Permissions" })).toHaveCount(0);
    const superAdmin = process.env.SUPER_ADMIN_EMAIL;
    test.skip(!superAdmin, "no super admin configured");
    await page.goto(`/admin/users?q=${superAdmin}`);
    await expect(page.locator("tbody tr")).toHaveCount(0);
  });
});
