import { parseArgs } from "node:util";
import { createStaff, disableStaff, setStaffPassword } from "../src/auth/staff";
import { closeDb } from "../src/db/client";
import { ensureShop, shopSlug } from "../src/services/shop";
import { askNewPassword, run } from "./prompt";

await run(async () => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { email: { type: "string" }, name: { type: "string", default: "พนักงานร้าน" } },
  });
  const [command] = positionals;
  const { email, name } = values;
  if (!email || !["add", "reset-password", "disable"].includes(command ?? "")) {
    throw new Error("วิธีใช้: pnpm staff add --email <อีเมล> [--name <ชื่อ>]\n        pnpm staff reset-password --email <อีเมล>\n        pnpm staff disable --email <อีเมล>");
  }
  try {
    if (command === "add") {
      const password = await askNewPassword();
      await ensureShop("ร้านของฉัน");
      await createStaff({ shopSlug: shopSlug(), email, name, password });
      console.log("เพิ่มพนักงานแล้ว");
    } else if (command === "reset-password") {
      await setStaffPassword(email, await askNewPassword());
      console.log("ตั้งรหัสผ่านใหม่แล้ว และออกจากระบบทุกเครื่อง");
    } else {
      await disableStaff(email);
      console.log("ปิดบัญชีแล้ว และออกจากระบบทุกเครื่อง");
    }
  } finally {
    await closeDb();
  }
});
