import { defineConfig } from "@playwright/test";
import { FAKE_STOCK } from "./tests/fake-stock";

// Its own database and port, so it can run beside the integration tests and the dev server.
process.env.TEST_DATABASE = "storefront_e2e";
const APP_URL = "http://127.0.0.1:3410";
await import("./tests/integration/env");
process.env.APP_URL = APP_URL;
const { DATABASE_URL, UPLOAD_DIR, ORDER_LINK_SECRET, SHOP_SLUG } = process.env as Record<string, string>;

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/integration/global-setup.ts",
  workers: 1,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  reporter: "list",
  // The installed Chrome, so no separate browser download is needed.
  use: { channel: "chrome", baseURL: APP_URL, viewport: { width: 375, height: 812 }, locale: "th-TH", screenshot: "only-on-failure" },
  webServer: {
    command: "pnpm exec next build && pnpm exec next start -H 127.0.0.1 -p 3410",
    url: `${APP_URL}/admin/login`,
    timeout: 120_000,
    env: { APP_URL, DATABASE_URL: DATABASE_URL!, UPLOAD_DIR: UPLOAD_DIR!, ORDER_LINK_SECRET: ORDER_LINK_SECRET!, SHOP_SLUG: SHOP_SLUG!, SMTP_USER: "", SMTP_APP_PASSWORD: "", NOTIFY_TO: "", TRUST_PROXY: "", ...FAKE_STOCK },
    reuseExistingServer: false,
  },
});
