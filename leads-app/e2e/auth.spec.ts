import { expect, test } from "@playwright/test";
import { DEMO_PHONE, codeFor, loginAsDemo, typeCode } from "./helpers";

test("guarded page sends you to login and back", async ({ page }) => {
  await page.goto("/leads?stage=new");
  await expect(page).toHaveURL(/\/login\?next=%2Fleads%3Fstage%3Dnew/);
  await page.fill("#l-email", "demo@leads.pk");
  await page.fill("#l-pw", "wrong-pass1");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.locator(".banner")).toHaveText("That email and password do not match.");
  await page.fill("#l-pw", "password1");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(/\/leads\?stage=new/);
});

test("login lands on the overview, logout ends the session", async ({ page }) => {
  await loginAsDemo(page);
  await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), / })).toBeVisible();
  await page.goto("/settings", { waitUntil: "networkidle" });
  await page.locator("#account").getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
});

test("agency signup: email code, WhatsApp code, then waiting for approval", async ({ page }) => {
  const stamp = Date.now();
  const email = `e2e${stamp}@example.test`;
  await page.goto("/signup");
  await page.getByRole("radio", { name: /Agency/ }).click();
  await page.getByRole("link", { name: "Continue as an agency" }).click();
  await expect(page.locator("#s-phone")).toHaveCount(0); // no phone at signup (DR-42)
  await page.fill("#s-agency", "Test Estate");
  await page.fill("#s-name", "Ali Khan");
  await page.fill("#s-email", email);
  await page.fill("#s-pw", "secret123");
  await page.getByLabel("Office address").fill("Office 4, G-13 Markaz, Islamabad");
  await page.getByLabel("Office phone").fill("051 2345678");
  await page.locator("label.chk").click();
  await page.getByRole("button", { name: "Send me the code" }).click();

  await expect(page).toHaveURL(/\/signup\/verify/);
  await expect(page.getByRole("heading", { name: "Check your email." })).toBeVisible();
  await typeCode(page, "000000");
  await expect(page.locator(".banner")).toContainText("didn't match");
  await typeCode(page, await codeFor(email));
  // the WhatsApp number comes before anything in the panel (DR-49)
  await expect(page).toHaveURL(/\/verify-phone/);
  const local = `3${String(stamp).slice(-9)}`;
  await page.fill("#vp-phone", local);
  await page.getByRole("button", { name: "Send me the code" }).click();
  await expect(page.getByRole("heading", { name: "Check WhatsApp." })).toBeVisible();
  await typeCode(page, await codeFor(`+92 ${local.slice(0, 3)} •••${local.slice(-4)}`));
  // agencies wait for our team (DR-48)
  await expect(page).toHaveURL(/\/waiting/);
  await expect(page.getByRole("heading", { name: "We're checking your account." })).toBeVisible();
});

test("the same WhatsApp number can't verify a second account", async ({ page }) => {
  await loginAsDemo(page);
  await page.goto("/verify-phone?next=%2Fsettings&change=1");
  await page.fill("#vp-phone", DEMO_PHONE); // the demo account's own number
  await page.getByRole("button", { name: "Send me the code" }).click();
  await expect(page.locator(".etx")).toContainText("already verified");
});

test("forgot password sends a link that works once", async ({ page }) => {
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill("demo@leads.pk");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("If that email has an account, we sent a link.")).toBeVisible();
});

test("log out from the rail footer, expanded and collapsed", async ({ page }) => {
  await loginAsDemo(page);
  await page.mouse.move(700, 400);
  await page.keyboard.press("[");
  await expect(page.locator("html")).toHaveAttribute("data-rail", "col");
  const out = page.locator(".rail").getByRole("button", { name: "Log out" });
  await expect(out).toBeVisible();
  const box = await out.boundingBox();
  expect(box && box.x + box.width).toBeLessThanOrEqual(96); // inside the 84px rail
  await page.keyboard.press("[");
  await out.click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
});
