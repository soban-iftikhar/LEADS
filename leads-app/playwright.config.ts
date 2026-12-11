import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3000);
// one app, three sites routed by host (DR-46); tests run against the panel unless they say otherwise
export const SITE = { buyer: `http://leads.localhost:${PORT}`, sell: `http://sell.localhost:${PORT}`, panel: `http://app.localhost:${PORT}` };
const SITE_ENV = `NEXT_PUBLIC_BUYER_URL=${SITE.buyer} NEXT_PUBLIC_SELL_URL=${SITE.sell} NEXT_PUBLIC_PANEL_URL=${SITE.panel}`;
// Codes are never sent during tests (AUTH_DELIVERY=log); the tests read them from this log.
export const SERVER_LOG = process.env.E2E_SERVER_LOG ?? "e2e/.server.log";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: SITE.panel, trace: "retain-on-failure", reducedMotion: "reduce" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `sh -c 'AUTH_DELIVERY=log ${SITE_ENV} npx next dev -p ${PORT} > ${SERVER_LOG} 2>&1'`,
    url: `${SITE.panel}/login`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
