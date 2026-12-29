import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

const password = randomBytes(24).toString("hex");
const port = process.env.DB_PORT ?? "55434";

// Never overwrite: a new password would lock us out of the existing database.
if (existsSync(".env")) {
  console.log("มี .env อยู่แล้ว ไม่ได้แก้ไข");
} else {
  writeFileSync(
    ".env",
    `POSTGRES_PASSWORD=${password}
DATABASE_URL=postgres://storefront:${password}@127.0.0.1:${port}/storefront
APP_URL=http://127.0.0.1:3400
SHOP_SLUG=shop
UPLOAD_DIR=./data/uploads
ORDER_LINK_SECRET=${randomBytes(32).toString("base64url")}
ORDER_LIMIT_PER_HOUR=30

# อีเมลแจ้งเตือนร้าน ดูวิธีใน README เว้นว่างได้
SMTP_USER=
SMTP_APP_PASSWORD=
NOTIFY_TO=

# เชื่อมกับ stock-app ดูวิธีใน README เว้นว่างได้
STOCK_URL=
STOCK_KEY=
`,
    { flag: "wx", mode: 0o600 },
  );
  console.log("สร้าง .env แล้ว");
}
