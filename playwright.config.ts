import { defineConfig } from "@playwright/test";

// Its own database and port, so it can run beside the integration tests and the dev server.
// Slot 2 has another pair, so two spec files can run at once after one `pnpm build` (E2E_PREBUILT=1).
const slot = process.env.E2E_SLOT === "2" ? 2 : 1;
process.env.TEST_DATABASE = slot === 2 ? "storefront_e2e2" : "storefront_e2e";
const port = 3409 + slot;
const APP_URL = `http://127.0.0.1:${port}`;
await import("./tests/integration/env");
process.env.APP_URL = APP_URL;
const { DATABASE_URL, UPLOAD_DIR, ORDER_LINK_SECRET, SHOP_SLUG } = process.env as Record<string, string>;

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: `test-results/${slot}`,
  globalSetup: "./tests/integration/global-setup.ts",
  workers: 1,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  reporter: "list",
  // The installed Chrome, so no separate browser download is needed.
  use: { channel: "chrome", baseURL: APP_URL, viewport: { width: 375, height: 812 }, locale: "th-TH", screenshot: "only-on-failure" },
  webServer: {
    command: `${process.env.E2E_PREBUILT ? "" : "pnpm exec next build && "}pnpm exec next start -H 127.0.0.1 -p ${port}`,
    url: `${APP_URL}/admin/login`,
    timeout: 120_000,
    env: { APP_URL, DATABASE_URL: DATABASE_URL!, UPLOAD_DIR: UPLOAD_DIR!, ORDER_LINK_SECRET: ORDER_LINK_SECRET!, SHOP_SLUG: SHOP_SLUG!, SMTP_USER: "", SMTP_APP_PASSWORD: "", NOTIFY_TO: "", TRUST_PROXY: "" },
    reuseExistingServer: false,
  },
});
