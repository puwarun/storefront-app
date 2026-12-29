import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { createStaff } from "@/auth/staff";
import { withTx } from "@/db/client";
import { notifications } from "@/db/schema";
import { editOrder } from "@/services/orders";
import { fakeStock } from "../fake-stock";
import { addFromCard, cartCount, orderFor, recipient, resetDb, seedProduct, seedShop } from "./helpers";

const email = "may@example.test";
const password = "a long enough one";
let shopId: string;

test.beforeEach(async ({ page }) => {
  await resetDb();
  ({ shopId } = await seedShop());
  await createStaff({ shopSlug: "shop", email, name: "เมย์", password });
  page.on("pageerror", (error) => { throw error; });
});

async function signIn(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("อีเมล").fill(email);
  await page.getByLabel("รหัสผ่าน").fill(password);
  await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
  await expect(page.getByRole("heading", { name: "ออเดอร์" })).toBeVisible();
}

test("ทุก path ใต้ /admin ยกเว้น login เด้งไป login เมื่อไม่มี session", async ({ page }) => {
  const { productId, variantIds } = await seedProduct(shopId);
  const o = await orderFor(shopId, variantIds[0]!, 12000);
  const paths = ["", "/orders", `/orders/${o.orderId}`, "/products", "/products/new", `/products/${productId}`, `/products/${productId}/preview`, "/categories", "/settings"];
  for (const path of paths) {
    await page.goto(`/admin${path}`);
    await expect(page, path).toHaveURL("/admin/login");
    expect(await page.content()).not.toContain(recipient.name);
  }
});

test("รหัสผิดบอกเหตุผล และออกจากระบบแล้วกลับเข้าไม่ได้", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel("อีเมล").fill(email);
  await page.getByLabel("รหัสผ่าน").fill("wrong password!");
  await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
  await expect(page.getByText("อีเมลหรือรหัสผ่านไม่ถูกต้อง")).toBeVisible();
  await signIn(page);
  await expect(page.getByText("ยังไม่ได้เปิดแจ้งเตือนทางอีเมล")).toBeVisible();
  await page.getByRole("button", { name: "ออกจากระบบ" }).click();
  await expect(page).toHaveURL("/admin/login");
  await page.goto("/admin/orders");
  await expect(page).toHaveURL("/admin/login");
});

test("เพิ่มสินค้าพร้อมรูป → ดูตัวอย่าง → เผยแพร่ → เห็นหน้าร้าน → กดของหมด → สั่งไม่ได้", async ({ page, context }) => {
  await signIn(page);
  await page.getByRole("link", { name: "สินค้า", exact: true }).click();
  await page.getByRole("link", { name: "เพิ่มสินค้า" }).click();
  await page.getByLabel("ชื่อสินค้า").fill("กะปิ");
  await page.getByLabel("รายละเอียด").fill("บรรทัดหนึ่ง\n<b>บรรทัดสอง</b>");
  await page.getByLabel("ชื่อแบบ").fill("กระปุก");
  await page.getByLabel("SKU", { exact: true }).fill("KAPI-1");
  await page.getByLabel("ราคา (บาท)").fill("1,250.50");
  await page.getByRole("button", { name: "บันทึกสินค้า" }).click();
  await expect(page.getByText("ร่าง", { exact: true })).toBeVisible();

  const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#844" } }).png().toBuffer();
  await page.getByLabel("เพิ่มรูป").setInputFiles({ name: "fake.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a photo") });
  await expect(page.getByText("ไฟล์นี้ไม่ใช่รูป")).toBeVisible();
  await page.getByLabel("เพิ่มรูป").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("img", { name: "รูปที่ 1" })).toBeVisible();

  const shop = await context.newPage();
  await shop.goto("/");
  await expect(shop.getByText("ร้านยังไม่ได้ลงสินค้า")).toBeVisible();

  const edit = page.url();
  await page.getByRole("link", { name: "ดูตัวอย่าง" }).click();
  await expect(page.getByRole("heading", { name: "กะปิ" })).toBeVisible();
  await expect(page.getByText("<b>บรรทัดสอง</b>")).toBeVisible();
  await expect(page.getByRole("button", { name: "ใส่ตะกร้า" })).toBeDisabled();
  await page.goto(edit);
  await page.getByRole("button", { name: "เผยแพร่" }).click();
  await expect(page.getByText("ขายอยู่", { exact: true })).toBeVisible();

  await shop.reload();
  await expect(shop.getByText("฿1,250.50")).toBeVisible();
  await addFromCard(shop, "กะปิ");
  await cartCount(shop, 1);

  await page.getByRole("link", { name: "สินค้า", exact: true }).click();
  await page.getByRole("switch", { name: "มีของ กะปิ กระปุก" }).click();
  await expect(page.getByRole("switch", { name: "มีของ กะปิ กระปุก" })).not.toBeChecked();
  await shop.goto("/cart");
  await expect(shop.getByText("ของหมด ไม่คิดในยอดนี้")).toBeVisible();
  await expect(shop.getByRole("link", { name: "กรอกข้อมูลจัดส่ง" })).toHaveCount(0);
});

test("รับเรื่องพร้อมค่าส่ง → ลูกค้าเห็นยอดรวมใหม่ → ส่งแล้ว", async ({ page, context }) => {
  const { variantIds } = await seedProduct(shopId, { name: "น้ำปลา", variants: [{ name: "ขวด", sku: "F", priceSatang: 3500 }] });
  const o = await orderFor(shopId, variantIds[0]!, 3500, 2);
  await signIn(page);
  await expect(page).toHaveTitle(/\(1\)/);
  await page.getByRole("link", { name: new RegExp(o.number) }).click();
  await expect(page.getByRole("link", { name: "0812345678" })).toHaveAttribute("href", "tel:0812345678");
  // Nothing is filled in for the staff, so an order cannot be taken with free shipping by accident.
  await expect(page.getByLabel("ค่าส่ง (บาท)")).toHaveValue("");
  await expect(page.getByRole("button", { name: "ใส่ค่าส่งก่อนรับเรื่อง" })).toBeDisabled();
  await page.getByLabel("ค่าส่ง (บาท)").fill("50");
  await page.getByRole("button", { name: "รับเรื่อง ยอดรวม ฿120" }).click();
  await expect(page.getByRole("button", { name: "ส่งแล้ว" })).toBeVisible();

  const customer = await context.newPage();
  await customer.goto(o.path);
  await expect(customer.getByTestId("total")).toHaveText("฿120");
  // A fee typed but not saved must not be lost by shipping, which cannot be undone.
  await page.getByLabel("ค่าส่ง (บาท)").fill("60");
  await expect(page.getByRole("button", { name: "ส่งแล้ว" })).toBeDisabled();
  await page.getByRole("button", { name: "บันทึกค่าส่ง" }).click();
  await page.getByRole("button", { name: "ส่งแล้ว" }).click();
  await expect(page.getByText("ยอดรวม ฿130")).toBeVisible();
  await page.getByRole("button", { name: "ยืนยันว่าส่งแล้ว" }).click();
  await expect(page.getByRole("button", { name: "ส่งแล้ว" })).toHaveCount(0);
  await customer.reload();
  await expect(customer.getByRole("heading", { name: "ส่งแล้ว" })).toBeVisible();
});

test("ลูกค้าแก้ขณะร้านเปิดหน้าค้าง: กดรับเรื่องแล้วเห็นข้อความเตือนและรายการใหม่", async ({ page }) => {
  const { variantIds } = await seedProduct(shopId, { variants: [{ name: "ขวด", sku: "F", priceSatang: 3500 }] });
  const variantId = variantIds[0]!;
  const o = await orderFor(shopId, variantId, 3500, 1);
  await signIn(page);
  await page.goto(`/admin/orders/${o.orderId}`);
  await expect(page.getByTestId("total")).toHaveText("฿35");
  await editOrder({ shopId }, { orderId: o.orderId, token: o.token, version: 1, lines: [{ variantId, quantity: 4 }], seen: [{ variantId, priceSatang: 3500 }], recipient });
  await page.getByLabel("ค่าส่ง (บาท)").fill("0");
  await page.getByRole("button", { name: "รับเรื่อง ยอดรวม ฿35" }).click();
  await expect(page.getByText("ลูกค้าเพิ่งแก้ออเดอร์นี้ ตรวจรายการล่าสุดแล้วกดรับเรื่องอีกครั้ง")).toBeVisible();
  await expect(page.getByTestId("total")).toHaveText("฿140");
  await page.getByRole("button", { name: "รับเรื่อง ยอดรวม ฿140" }).click();
  await expect(page.getByRole("button", { name: "ส่งแล้ว" })).toBeVisible();
});

test("ค่าส่งที่พิมพ์ผิดรับเรื่องไม่ได้ และเพื่อนร่วมร้านรับเรื่องไปก่อนแล้วเห็นค่าส่งที่บันทึกไว้", async ({ page, context }) => {
  const { variantIds } = await seedProduct(shopId, { variants: [{ name: "ขวด", sku: "F", priceSatang: 3500 }] });
  const o = await orderFor(shopId, variantIds[0]!, 3500);
  await signIn(page);
  await page.goto(`/admin/orders/${o.orderId}`);
  await page.getByLabel("ค่าส่ง (บาท)").fill("ห้าสิบ");
  await page.getByRole("button", { name: "รับเรื่อง", exact: true }).click();
  await expect(page.getByText("ราคาต้องเป็นตัวเลข")).toBeVisible();

  const other = await context.newPage();
  await other.goto(`/admin/orders/${o.orderId}`);
  await other.getByLabel("ค่าส่ง (บาท)").fill("๔๐");
  await other.getByRole("button", { name: "รับเรื่อง ยอดรวม ฿75" }).click();
  await expect(other.getByRole("button", { name: "ส่งแล้ว" })).toBeEnabled();
  await page.reload();
  await expect(page.getByLabel("ค่าส่ง (บาท)")).toHaveValue("40");
  await expect(page.getByRole("button", { name: "ส่งแล้ว" })).toBeEnabled();
});

test("ยกเลิกต้องมีเหตุผล ออกลิงก์ใหม่ได้ และเห็นว่าแจ้งเตือนไม่สำเร็จ", async ({ page, request }) => {
  const { variantIds } = await seedProduct(shopId);
  const o = await orderFor(shopId, variantIds[0]!, 12000);
  await withTx((tx) => tx.update(notifications).set({ status: "failed", attempts: 5 }));
  await signIn(page);
  await expect(page.getByText("แจ้งเตือนไม่สำเร็จ")).toBeVisible();
  await page.goto(`/admin/orders/${o.orderId}`);
  await page.getByRole("button", { name: "ลองแจ้งเตือนอีกครั้ง" }).click();
  await expect(page.getByText("แจ้งเตือนไม่สำเร็จ")).toHaveCount(0);

  await page.getByRole("button", { name: "ออกลิงก์ใหม่" }).click();
  await page.getByRole("button", { name: "ยืนยันออกลิงก์ใหม่" }).click();
  const link = await page.getByLabel("ลิงก์ของลูกค้า").inputValue();
  expect(link).toContain(`/o/${o.orderId}/`);
  expect((await request.get(o.path)).status()).toBe(404);
  expect((await request.get(link)).status()).toBe(200);

  await page.getByRole("button", { name: "ยกเลิกออเดอร์" }).click();
  await page.getByLabel("เหตุผลที่ยกเลิก").fill("ของหมด");
  await page.getByRole("button", { name: "ยืนยันยกเลิก" }).click();
  await expect(page.getByText("เหตุผล: ของหมด")).toBeVisible();
});

test("หมวดหมู่และข้อมูลร้านแก้แล้วเห็นหน้าร้าน", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "หมวดหมู่" }).click();
  await page.getByRole("button", { name: "เพิ่มหมวดหมู่" }).click();
  await page.getByLabel("ชื่อหมวดหมู่ที่ 1").fill("ของแห้ง");
  await page.getByRole("button", { name: "บันทึกหมวดหมู่" }).click();
  await expect(page.getByText("บันทึกแล้ว")).toBeVisible();
  // Saving again must not add the same category twice.
  await page.getByRole("button", { name: "บันทึกหมวดหมู่" }).click();
  await expect(page.getByText("บันทึกแล้ว")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(/^ชื่อหมวดหมู่ที่/)).toHaveCount(1);
  await page.getByRole("link", { name: "ตั้งค่าร้าน" }).click();
  await page.getByLabel("ชื่อร้าน").fill("ร้านป้าแดง");
  await page.getByLabel("เบอร์ติดต่อ").fill("02-123-4567");
  await page.getByRole("button", { name: "บันทึกข้อมูลร้าน" }).click();
  await expect(page.getByText("บันทึกแล้ว")).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("link", { name: "ร้านป้าแดง" })).toBeVisible();
  await expect(page.getByRole("link", { name: "ของแห้ง" })).toBeVisible();
  await expect(page.getByRole("link", { name: "021234567" })).toBeVisible();
});

test("กด login ก่อน JavaScript โหลด: รหัสผ่านไม่ไปอยู่ในที่อยู่เว็บ", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/admin/login");
  await page.getByLabel("อีเมล").fill(email);
  await page.getByLabel("รหัสผ่าน").fill(password);
  await page.getByLabel("รหัสผ่าน").press("Enter");
  await page.waitForLoadState();
  expect(page.url()).not.toContain("password");
  await context.close();
});

test("จับคู่กับ stock-app: ของไม่พอรับเรื่องไม่ได้ พอแล้วตัด ยกเลิกแล้วคืน", async ({ page }) => {
  const stock = await fakeStock({ SOY: 3 }, { "SOY/ขวด": 1 });
  try {
    const { productId, variantIds } = await seedProduct(shopId, { name: "ซีอิ๊ว", variants: [{ name: "ขวด", sku: "S1", priceSatang: 5000 }] });
    await signIn(page);
    await page.goto(`/admin/products/${productId}`);
    await page.getByLabel("SKU ใน stock-app").fill("NOPE");
    await page.getByLabel("หน่วยที่ตัด").fill("ขวด");
    await page.getByRole("button", { name: "บันทึกสินค้า" }).click();
    await expect(page.getByText("ไม่พบ SKU NOPE")).toBeVisible();
    await page.getByLabel("SKU ใน stock-app").fill("SOY");
    await page.getByRole("button", { name: "บันทึกสินค้า" }).click();
    await expect(page.getByText("บันทึกแล้ว")).toBeVisible();
    await page.goto("/admin/products");
    await expect(page.getByText("มีของ ตาม stock-app")).toBeVisible();
    await expect(page.getByRole("switch")).toHaveCount(0);

    const o = await orderFor(shopId, variantIds[0]!, 5000, 3);
    stock.have.SOY = 1;
    await page.goto(`/admin/orders/${o.orderId}`);
    await page.getByLabel("ค่าส่ง (บาท)").fill("0");
    await page.getByRole("button", { name: /^รับเรื่อง/ }).click();
    await expect(page.getByText("ของไม่พอ: SOY")).toBeVisible();
    stock.have.SOY = 3;
    await page.getByRole("button", { name: /^รับเรื่อง/ }).click();
    await expect(page.getByText("ตัดสต๊อกแล้ว")).toBeVisible();
    expect(stock.have.SOY).toBe(0);
    await page.getByRole("button", { name: "ยกเลิกออเดอร์" }).click();
    await page.getByLabel("เหตุผลที่ยกเลิก").fill("ลองระบบ");
    await page.getByRole("button", { name: "ยืนยันยกเลิก" }).click();
    await expect(page.getByText("คืนสต๊อกแล้ว")).toBeVisible();
    expect(stock.have.SOY).toBe(3);
  } finally {
    await stock.stop();
  }
});
