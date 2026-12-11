import { SITE } from "../playwright.config";
import { expect, type Page, test } from "@playwright/test";
import { loginAsAdmin } from "./helpers";

// each test opens a few admin pages the dev server compiles on first visit; on a small machine a
// full run needs more than the default 30 s per test
test.describe.configure({ timeout: 90_000 });

// shared checks of the list engine on any screen: sort cycles, archive asks, Undo restores
async function sortCycles(page: Page, header: string, key: string) {
  const th = page.getByRole("columnheader", { name: header });
  await th.getByRole("button").click();
  await expect(page).toHaveURL(new RegExp(`sort=${key}\\.asc`));
  await expect(th).toHaveAttribute("aria-sort", "ascending");
  await th.getByRole("button").click();
  await expect(page).toHaveURL(new RegExp(`sort=${key}\\.desc`));
  await th.getByRole("button").click();
  await expect(page).not.toHaveURL(/sort=/);
}

async function archiveAndUndo(page: Page) {
  const first = page.locator("tbody tr").first();
  const title = (await first.locator(".tt b").textContent()) ?? "";
  await first.getByRole("button", { name: "Archive" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Archive" }).click();
  await expect(page.getByRole("status").getByText("Archived")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("status").getByText("Restored")).toBeVisible();
  await expect(page.locator("tbody tr .tt b", { hasText: title }).first()).toBeVisible();
}

test.describe("admin lists: properties", () => {
  test("selection filters by area, sorts, invites and archives with undo", async ({ page }) => {
    await loginAsAdmin(page, "/admin/properties/selection");
    await page.getByLabel("Filter by Area").selectOption("g-13");
    await expect(page).toHaveURL(/filter=g-13/);
    await sortCycles(page, "Price", "price");
    await page.getByRole("tab", { name: /^New/ }).click();
    await expect(page).toHaveURL(/tab=new/);
    await page.locator("tbody tr").first().getByRole("button", { name: "Invite" }).click();
    await expect(page.getByRole("status").getByText(/Invite sent|don't have the seller/)).toBeVisible();
    await archiveAndUndo(page);
  });

  test("areas: add with a missing field, save, then archive with undo", async ({ page }) => {
    await loginAsAdmin(page, "/admin/properties/areas");
    await page.getByRole("button", { name: "Add area" }).click();
    const drawer = page.getByRole("dialog", { name: "Add area" });
    await drawer.getByRole("button", { name: "Add area" }).click();
    await expect(drawer.getByText("Area name is needed")).toBeVisible();
    const name = `Test Area ${Date.now()}`;
    await drawer.getByLabel("Area name").fill(name);
    await drawer.getByRole("button", { name: "Add area" }).click();
    await expect(page.getByRole("status").getByText("Area added")).toBeVisible();
    await page.getByRole("searchbox", { name: "Search Areas" }).fill(name);
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await archiveAndUndo(page);
  });
});

test.describe("admin lists: listings", () => {
  test("review queue sorts and approves a waiting listing", async ({ page }) => {
    await loginAsAdmin(page, "/admin/listings/review");
    await expect(page.getByRole("tablist", { name: "Status" })).toHaveCount(0);
    await sortCycles(page, "Price", "price");
    const rows = page.locator("tbody tr");
    const before = await rows.count();
    await rows.first().getByRole("button", { name: "Approve" }).click();
    await expect(page.getByRole("status").getByText("Listing approved")).toBeVisible();
    await expect(rows).toHaveCount(before - 1);
  });
});

test.describe("admin lists: all listings", () => {
  test("tabs, type filter, search, export link and archive with undo", async ({ page }) => {
    await loginAsAdmin(page, "/admin/listings");
    await page.getByRole("tab", { name: /^Live/ }).click();
    await expect(page).toHaveURL(/tab=live/);
    await page.getByLabel("Filter by Type").selectOption("house");
    await expect(page).toHaveURL(/filter=house/);
    const exportLink = page.getByRole("link", { name: "Export" });
    await expect(exportLink).toHaveAttribute("href", /\/api\/admin\/export\/listings\?tab=live&filter=house/);
    const csv = await page.request.get((await exportLink.getAttribute("href")) ?? "");
    expect(csv.headers()["content-type"]).toContain("text/csv");
    expect((await csv.text()).split("\r\n")[0]).toBe("Sr.,Property,Customer,Price,Status");
    await page.getByRole("tab", { name: /^All/ }).click();
    await sortCycles(page, "Customer", "customer");
    await archiveAndUndo(page);
  });
});

test.describe("admin lists: outreach", () => {
  test("campaigns pause and resume with undo", async ({ page }) => {
    await loginAsAdmin(page, "/admin/outreach/campaigns");
    await page.getByRole("tab", { name: /^Running/ }).click();
    const row = page.locator("tbody tr").first();
    await row.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByRole("status").getByText("Campaign paused")).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("status").getByText("Campaign resumed")).toBeVisible();
  });

  test("replies: the button follows the meaning, deciding clears it, undo brings it back", async ({ page }) => {
    await loginAsAdmin(page, "/admin/outreach/replies");
    const inbox = page.getByRole("navigation", { name: "Replies to check" });
    const before = await inbox.getByRole("link").count();
    expect(before).toBeGreaterThan(0);
    const meaning = page.getByRole("radiogroup", { name: "What the reply means" });
    await meaning.getByRole("radio", { name: "Not interested" }).click();
    await expect(meaning.getByRole("radio", { name: "Not interested" })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("status").getByText("Saved")).toBeVisible();
    await expect(inbox.getByRole("link")).toHaveCount(before - 1);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("status").getByText("Back in the inbox")).toBeVisible();
    await expect(inbox.getByRole("link")).toHaveCount(before);
  });

  test("templates: meta tabs, edit in the drawer, archive with undo", async ({ page }) => {
    await loginAsAdmin(page, "/admin/outreach/templates");
    await page.getByRole("tab", { name: /^Approved/ }).click();
    await expect(page).toHaveURL(/tab=approved/);
    await page.locator("tbody tr").first().getByRole("button", { name: "Edit" }).click();
    const drawer = page.getByRole("dialog", { name: "Edit template" });
    await drawer.getByLabel("Message").fill("short");
    await drawer.getByRole("button", { name: "Save" }).click();
    await expect(drawer.getByText("Message is needed")).toBeVisible();
    await page.keyboard.press("Escape");
    await archiveAndUndo(page);
  });

  test("contacts: find by phone number, add one, mark do not contact", async ({ page }) => {
    await loginAsAdmin(page, "/admin/outreach/contacts");
    await page.getByRole("button", { name: "Add contact" }).click();
    const drawer = page.getByRole("dialog", { name: "Add contact" });
    const n = String(Date.now()).slice(-7);
    await drawer.getByLabel("Name").fill(`Test Buyer ${n}`);
    await drawer.getByLabel("WhatsApp").fill(`0399${n}`);
    await drawer.getByRole("button", { name: "Add contact" }).click();
    await expect(page.getByRole("status").getByText("Contact added")).toBeVisible();
    await page.getByRole("searchbox", { name: "Search Contacts" }).fill(`0399 ${n}`);
    const row = page.locator("tbody tr");
    await expect(row).toHaveCount(1);
    await expect(row.first()).toContainText(`•••${n.slice(-4)}`);
    await row.first().getByRole("button", { name: "Edit" }).click();
    await page.getByRole("dialog", { name: "Edit contact" }).getByLabel("Messages").selectOption("dnc");
    await page.getByRole("dialog", { name: "Edit contact" }).getByRole("button", { name: "Save" }).click();
    await expect(row.first()).toContainText("Do not contact");
  });
});

test.describe("admin lists: leads and customers", () => {
  test("all leads: stage tabs, source filter, sort and archive with undo", async ({ page }) => {
    await loginAsAdmin(page, "/admin/leads");
    await page.getByRole("tab", { name: /^New/ }).click();
    await expect(page).toHaveURL(/tab=new/);
    await page.getByLabel("Filter by Source").selectOption("reply");
    await expect(page).toHaveURL(/filter=reply/);
    await page.getByRole("tab", { name: /^All/ }).click();
    await page.getByLabel("Filter by Source").selectOption("all");
    await sortCycles(page, "Buyer", "buyer");
    await archiveAndUndo(page);
  });

  test("reports: uphold an open report", async ({ page }) => {
    await loginAsAdmin(page, "/admin/leads/reports");
    await page.getByRole("tab", { name: /^Open/ }).click();
    await page.locator("tbody tr").first().getByRole("button", { name: "Uphold" }).click();
    await expect(page.getByRole("status").getByText("Lead returned to the package")).toBeVisible();
  });

  test("accounts: suspend asks first, suspended can't sign in, undo reactivates", async ({ page, browser, baseURL }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page, "/admin/customers/accounts?q=naveed.owner");
    const row = page.locator("tbody tr").first();
    await expect(row.getByRole("button", { name: "Archive" })).toHaveCount(0);
    await row.getByRole("button", { name: "Suspend" }).click();
    const confirm = page.getByRole("alertdialog", { name: /Suspend Naveed Butt/ });
    await expect(confirm).toContainText("Nothing is deleted");
    await confirm.getByRole("button", { name: "Suspend" }).click();
    await expect(page.getByRole("status").getByText("Account suspended")).toBeVisible();
    await expect(row).toContainText("Suspended");

    const other = await browser.newPage({ baseURL });
    await other.goto("/login");
    await other.fill("#l-email", "naveed.owner@example.test");
    await other.fill("#l-pw", "password1");
    await other.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(other).toHaveURL(/\/login/);
    await other.close();

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("status").getByText("Account reactivated")).toBeVisible();
    await expect(row).toContainText("Active");
  });

  test("orders: behind tab, plan filter, delivered bars and archive with undo", async ({ page }) => {
    await loginAsAdmin(page, "/admin/customers/orders");
    await expect(page.locator("tbody tr").first().getByRole("progressbar")).toBeVisible();
    await page.getByRole("tab", { name: /^Behind/ }).click();
    await expect(page).toHaveURL(/tab=behind/);
    await page.getByRole("tab", { name: /^All/ }).click();
    const plan = page.getByLabel("Filter by Plan");
    await plan.selectOption({ index: 1 });
    await expect(page).toHaveURL(/filter=[0-9a-f-]{36}/);
    await plan.selectOption("all");
    await sortCycles(page, "Delivered", "delivered");
    await archiveAndUndo(page);
  });

  test("payments: method filter and confirming a bank transfer", async ({ page }) => {
    await loginAsAdmin(page, "/admin/customers/payments");
    await page.getByLabel("Filter by Method").selectOption("bank_transfer");
    await expect(page).toHaveURL(/filter=bank_transfer/);
    await page.getByRole("tab", { name: /^Pending/ }).click();
    await page.locator("tbody tr").first().getByRole("button", { name: "Confirm" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByRole("status").getByText("Payment confirmed · package started")).toBeVisible();
  });
});

test.describe("admin lists: crawlers and settings", () => {
  test("sources: run now queues a crawl; editing the rate saves", async ({ page }) => {
    await loginAsAdmin(page, "/admin/crawlers/sources");
    await page.locator("tbody tr").first().getByRole("button", { name: "Run now" }).click();
    await expect(page.getByRole("status").getByText("Crawl started")).toBeVisible();
    await page.locator("tbody tr").first().getByRole("button", { name: "Edit" }).click();
    const drawer = page.getByRole("dialog", { name: "Edit source" });
    await drawer.getByLabel("Requests per minute").fill("500");
    await drawer.getByRole("button", { name: "Save" }).click();
    await expect(drawer.getByText("At most 120 a minute")).toBeVisible();
    await drawer.getByLabel("Requests per minute").fill("20");
    await drawer.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status").getByText("Source saved")).toBeVisible();
  });

  test("schedules: repeats filter, add one with a next run, archive with undo", async ({ page }) => {
    await loginAsAdmin(page, "/admin/crawlers/schedules");
    await page.getByLabel("Filter by Repeats").selectOption("every_2h");
    await expect(page).toHaveURL(/filter=every_2h/);
    await page.getByLabel("Filter by Repeats").selectOption("all");
    await page.getByRole("button", { name: "New schedule" }).click();
    const drawer = page.getByRole("dialog", { name: "New schedule" });
    const name = `Test sweep ${Date.now()}`;
    await drawer.getByLabel("Name").fill(name);
    await drawer.getByLabel("What").fill("Rawalpindi · plots");
    await drawer.getByLabel("Repeats").selectOption("EVERY_6H");
    await drawer.getByRole("button", { name: "New schedule" }).click();
    await expect(page.getByRole("status").getByText("Schedule added")).toBeVisible();
    await page.getByRole("searchbox", { name: "Search Schedules" }).fill(name);
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.locator("tbody tr").first()).toContainText("Every 6 h");
    await archiveAndUndo(page);
  });

  test("general settings: a bad value is refused, a good one is saved and kept", async ({ page }) => {
    await loginAsAdmin(page, "/admin/settings");
    const threshold = page.getByLabel("AI must be this sure");
    await threshold.fill("20");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Threshold: at least 50")).toBeVisible();
    const value = String(70 + (Date.now() % 20));
    await threshold.fill(value);
    await page.getByRole("radio", { name: /WhatsApp link/ }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status").getByText("Settings saved")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("AI must be this sure")).toHaveValue(value);
    await expect(page.getByRole("radio", { name: /WhatsApp link/ })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("radio", { name: /Cloud API/ }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status").getByText("Settings saved")).toBeVisible();
  });

  test("packages: add a hidden package with a lakh price, per lead computed, archive with undo", async ({ page }) => {
    await loginAsAdmin(page, "/admin/settings/packages");
    await page.getByRole("button", { name: "New package" }).click();
    const drawer = page.getByRole("dialog", { name: "New package" });
    const name = `Trial ${String(Date.now()).slice(-6)}`;
    await drawer.getByLabel("Name").fill(name);
    await drawer.getByLabel("Leads").fill("10");
    await drawer.getByLabel("Price (PKR)").fill("1.2 Lac");
    await drawer.getByLabel("Status").selectOption("hidden");
    await drawer.getByRole("button", { name: "New package" }).click();
    await expect(page.getByRole("status").getByText("Package added")).toBeVisible();
    await page.getByRole("searchbox", { name: "Search Packages" }).fill(name);
    await expect(page.locator("tbody tr")).toHaveCount(1);
    const row = page.locator("tbody tr").first();
    await expect(row).toContainText("1.2 Lac");
    await expect(row).toContainText("PKR 12,000");
    await expect(row).toContainText("Hidden");
    await archiveAndUndo(page);
  });

  test("api keys: only the last four are shown; replacing a key updates them", async ({ page }) => {
    await loginAsAdmin(page, "/admin/settings/keys");
    await page.getByRole("searchbox", { name: "Search API keys" }).fill("Crawler proxy");
    await expect(page.locator("tbody tr")).toHaveCount(1);
    const row = page.locator("tbody tr").first();
    await expect(row).toContainText("Crawler proxy");
    await expect(row).toContainText("••••");
    await expect(page.locator("body")).not.toContainText("dev-proxy-key");
    await row.getByRole("button", { name: "Edit" }).click();
    const drawer = page.getByRole("dialog", { name: "Edit key" });
    await expect(drawer.getByLabel("Key")).toHaveValue("");
    const tail = String(Date.now()).slice(-4);
    await drawer.getByLabel("Key").fill(`new-proxy-secret-${tail}`);
    await drawer.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status").getByText("Key replaced")).toBeVisible();
    await expect(row).toContainText(`••••${tail}`);
    await row.getByRole("button", { name: "Test" }).click();
    await expect(page.getByRole("status").getByText("We can't test this service from here yet.")).toBeVisible();
  });

  test("team: you can't deactivate yourself; invite shows the sign-in once; deactivate with undo", async ({ page }) => {
    await loginAsAdmin(page, "/admin/settings/team");
    await expect(page.locator(".rme small")).toHaveText("Super admin");
    const me = page.locator("tbody tr", { hasText: "(you)" });
    await expect(me.getByRole("button", { name: "Deactivate" })).toHaveCount(0);
    await page.getByRole("button", { name: "Invite person" }).click();
    const drawer = page.getByRole("dialog", { name: "Invite person" });
    const email = `ops${Date.now()}@example.test`;
    await drawer.getByLabel("Name").fill("Test Operator");
    await drawer.getByLabel("Email").fill(email);
    await drawer.getByRole("button", { name: "Invite person" }).click();
    const reveal = page.getByRole("dialog", { name: `Sign-in details for ${email}` });
    await expect(reveal).toContainText("otpauth://totp/");
    await reveal.getByRole("button", { name: "Done" }).click();
    await page.getByRole("searchbox", { name: "Search Team" }).fill(email);
    await expect(page.locator("tbody tr")).toHaveCount(1);
    const row = page.locator("tbody tr").first();
    await row.getByRole("button", { name: "Deactivate" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Deactivate" }).click();
    await expect(row).toContainText("Deactivated");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(row).toContainText("Active");
  });

  test("site health: vitals by device, open an error, mark it fixed", async ({ page }) => {
    await loginAsAdmin(page, "/admin/settings/health");
    await expect(page.getByRole("region", { name: /LCP/ })).toContainText(/Good|Needs work|Poor/);
    await page.getByRole("group", { name: "Device" }).getByRole("button", { name: "Desktop" }).click();
    await expect(page).toHaveURL(/device=desktop/);
    const open = page.locator(".err", { hasText: "Open" }).first();
    await open.getByRole("button").first().click();
    await expect(open.locator("pre")).toBeVisible();
    await open.getByRole("button", { name: "Mark fixed" }).click();
    await expect(page.getByRole("status").getByText("Marked fixed")).toBeVisible();
  });

  test("telemetry: a browser error reaches the server", async ({ request }) => {
    const res = await request.post("/api/telemetry/errors", { data: { errors: [{ message: `e2e probe ${Date.now()}`, path: "/probe" }] }, headers: { Origin: SITE.panel } });
    expect(res.status()).toBe(204);
    const bad = await request.post("/api/telemetry/vitals", { data: { vitals: [{ name: "XYZ", value: 1, path: "/", device: "mobile" }] }, headers: { Origin: SITE.panel } });
    expect(bad.status()).toBe(422);
  });

  test("activity log: read only, numbered, filters by section and sorts by time", async ({ page }) => {
    await loginAsAdmin(page, "/admin/settings/activity");
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(page.getByRole("columnheader", { name: "Actions" })).toHaveCount(0);
    await expect(page.locator("tbody tr .sr").first()).toHaveText("1");
    await page.getByLabel("Filter by Where").selectOption("crawlers");
    await expect(page).toHaveURL(/filter=crawlers/);
    await sortCycles(page, "When", "when");
  });
});
