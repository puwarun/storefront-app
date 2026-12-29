import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Point everything at storefront_test (or another test database) before any app code reads the environment.
if (existsSync(".env")) process.loadEnvFile(".env");
const value = process.env.DATABASE_URL;
if (!value) throw new Error("DATABASE_URL is not set: run pnpm init-env");
const url = new URL(value);
url.pathname = `/${process.env.TEST_DATABASE ?? "storefront_test"}`;
process.env.DATABASE_URL = url.toString();
process.env.UPLOAD_DIR = join(tmpdir(), `${process.env.TEST_DATABASE ?? "storefront_test"}-uploads`);
process.env.APP_URL = "http://127.0.0.1:3400";
process.env.SHOP_SLUG = "shop";
process.env.ORDER_LIMIT_PER_HOUR = "30";
process.env.ORDER_LINK_SECRET = "test-only-secret-test-only-secret";
// Tests never send real email.
for (const key of ["SMTP_USER", "SMTP_APP_PASSWORD", "NOTIFY_TO", "TRUST_PROXY", "STOCK_URL", "STOCK_KEY"]) delete process.env[key];
