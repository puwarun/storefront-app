import { expect, test } from "@playwright/test";
import { confirmOrder, listOrders } from "@/services/order-admin";
import { fakeStock } from "../fake-stock";
import { addFromCard, cartCount, fillRecipient, orderFor, patchVariant, putInCategory, resetDb, seedProduct, seedShop } from "./helpers";

let shopId: string;
let staffId: string;
let fish: string;
let rice: string;

test.beforeEach(async ({ page }) => {
  await resetDb();
  ({ shopId, staffId } = await seedShop());
  fish = (await seedProduct(shopId, { name: "น้ำปลา", variants: [{ name: "ขวด", sku: "FISH", priceSatang: 3500 }] })).variantIds[0]!;
  rice = (await seedProduct(shopId, { name: "ข้าวหอม", variants: [{ name: "ถุง", sku: "RICE", priceSatang: 20000 }] })).variantIds[0]!;
  // A blocked script or a crash must fail the test even when the screen looks right.
  page.on("pageerror", (error) => { throw error; });
});

test("card → ตะกร้า → รายละเอียด → เพิ่ม → สั่ง → เห็นเลขออเดอร์", async ({ page }) => {
  await page.goto("/");
  await addFromCard(page, "น้ำปลา");
  await expect(page.getByRole("status")).toContainText("ใส่ตะกร้าแล้ว");
  await cartCount(page, 1);
  await expect(page).toHaveURL("/");

  await page.getByRole("link", { name: "น้ำปลา", exact: true }).click();
  await expect(page.getByRole("heading", { name: "น้ำปลา" })).toBeVisible();
  await page.getByRole("button", { name: "เพิ่มจำนวน" }).click();
  await page.getByRole("button", { name: "ใส่ตะกร้า", exact: true }).click();
  await cartCount(page, 3);

  await page.getByRole("link", { name: "ตะกร้า 3 ชิ้น" }).click();
  await expect(page.getByText("ยังไม่รวมค่าส่ง")).toBeVisible();
  await expect(page.getByTestId("total")).toHaveText("฿105");
  await page.reload();
  await cartCount(page, 3);
  await page.getByRole("link", { name: "กรอกข้อมูลจัดส่ง" }).click();
  await fillRecipient(page);
  await page.getByRole("button", { name: /ส่งออเดอร์/ }).click();

  await expect(page).toHaveURL(/\/o\//);
  await expect(page.getByText(/^\d{6}-[2-9A-Z]{4}$/)).toBeVisible();
  await expect(page.getByTestId("total")).toHaveText("฿105");
  await cartCount(page, 0);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(wide).toBe(false);
});

test("สินค้าหลายแบบ: ปุ่มบน card พาไปหน้าเลือกแบบ ตะกร้ายังว่าง", async ({ page }) => {
  await seedProduct(shopId, { name: "ซอส", variants: [{ name: "เล็ก", sku: "S1", priceSatang: 1000 }, { name: "ใหญ่", sku: "S2", priceSatang: 2500 }, { name: "หมด", sku: "S3", priceSatang: 9900, inStock: false }] });
  await page.goto("/");
  await page.getByRole("link", { name: "เลือกแบบ ซอส" }).click();
  await expect(page.getByRole("heading", { name: "ซอส" })).toBeVisible();
  await cartCount(page, 0);
  await expect(page.getByRole("radio", { name: /หมด/ })).toBeDisabled();
  await page.getByRole("radio", { name: /ใหญ่/ }).check();
  await page.getByRole("button", { name: "ใส่ตะกร้า", exact: true }).click();
  await page.getByRole("link", { name: "ตะกร้า 1 ชิ้น" }).click();
  await expect(page.getByTestId("total")).toHaveText("฿25");
});

test("ของหมดยังแสดงแต่ใส่ตะกร้าไม่ได้ และค้นหากรองได้", async ({ page }) => {
  await patchVariant(fish, { inStock: false });
  await page.goto("/");
  await expect(page.getByText("ของหมด")).toBeVisible();
  await expect(page.getByRole("button", { name: "ใส่ตะกร้า น้ำปลา" })).toHaveCount(0);
  await page.getByLabel("ค้นหาสินค้า").fill("rice");
  await page.getByLabel("ค้นหาสินค้า").press("Enter");
  await expect(page.getByRole("link", { name: "น้ำปลา", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "ข้าวหอม", exact: true })).toBeVisible();
});

test("หน้าแรกแบ่งชั้นตามหมวด หมวดที่ของเยอะกดดูทั้งหมดได้ และของไม่มีหมวดยังหาเจอ", async ({ page }) => {
  const ids = [];
  for (let i = 1; i <= 9; i++) ids.push((await seedProduct(shopId, { name: `ขนม ${i}` })).productId);
  await putInCategory(shopId, "ขนม", ids);
  await page.goto("/");
  const snacks = page.getByRole("region", { name: "ขนม" });
  await expect(snacks.getByRole("listitem")).toHaveCount(8);
  const others = page.getByRole("region", { name: "อื่นๆ" });
  await expect(others.getByRole("link", { name: "น้ำปลา", exact: true })).toBeVisible();
  await expect(others.getByRole("link", { name: /ดูทั้งหมด/ })).toHaveCount(0);
  await snacks.getByRole("link", { name: "ดูทั้งหมด ขนม" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "ขนม" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(9);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(wide).toBe(false);
});

test("แบบในตะกร้าถูกเลิกขาย: หน้าตะกร้าบอกชื่อ/จำนวนที่เอาออกและสั่งต่อได้", async ({ page }) => {
  await page.goto("/");
  await addFromCard(page, "น้ำปลา");
  await addFromCard(page, "ข้าวหอม");
  await cartCount(page, 2);
  await patchVariant(fish, { retiredAt: new Date() });
  await page.goto("/cart");
  await expect(page.getByText("เอาออกจากตะกร้าแล้ว 1 รายการ")).toBeVisible();
  await cartCount(page, 1);
  await page.getByRole("link", { name: "กรอกข้อมูลจัดส่ง" }).click();
  await fillRecipient(page);
  await page.getByRole("button", { name: /ส่งออเดอร์/ }).click();
  await expect(page).toHaveURL(/\/o\//);
});

test("ตะกร้าเสียในเบราว์เซอร์: หน้าเว็บไม่พัง", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cart", "{เสีย"));
  await page.goto("/cart");
  await expect(page.getByText("ยังไม่มีสินค้าในตะกร้า")).toBeVisible();
});

test("ราคาเปลี่ยนระหว่างกรอก: เห็นราคาเก่าและใหม่ ต้องกดยืนยันอีกครั้ง", async ({ page }) => {
  await page.goto("/");
  await addFromCard(page, "น้ำปลา");
  await page.goto("/checkout");
  await fillRecipient(page);
  await expect(page.getByTestId("total")).toHaveText("฿35");
  await patchVariant(fish, { priceSatang: 4200 });
  await page.getByRole("button", { name: /ส่งออเดอร์/ }).click();
  const notice = page.getByRole("alert").filter({ hasText: "ยังไม่ได้ส่ง" });
  await expect(notice).toContainText("เดิม ฿35 ตอนนี้ ฿42");
  await expect(page).toHaveURL("/checkout");
  await page.getByRole("button", { name: "ยืนยันยอดใหม่และส่งออเดอร์" }).click();
  await expect(page).toHaveURL(/\/o\//);
  await expect(page.getByTestId("total")).toHaveText("฿42");
});

test("สั่งแล้วกดย้อนกลับ ตะกร้าว่าง", async ({ page }) => {
  await page.goto("/");
  await addFromCard(page, "น้ำปลา");
  await page.getByRole("link", { name: "ตะกร้า 1 ชิ้น" }).click();
  await page.getByRole("link", { name: "กรอกข้อมูลจัดส่ง" }).click();
  await fillRecipient(page);
  await page.getByRole("button", { name: /ส่งออเดอร์/ }).click();
  await expect(page).toHaveURL(/\/o\//);
  await page.goBack();
  await expect(page.getByText("ยังไม่มีสินค้าในตะกร้า")).toBeVisible();
});

test("สองแท็บใส่คนละสินค้า ทั้งสองแท็บเห็น 2 รายการ", async ({ page, context }) => {
  const second = await context.newPage();
  await Promise.all([page.goto("/"), second.goto("/")]);
  await addFromCard(page, "น้ำปลา");
  await cartCount(second, 1);
  await addFromCard(second, "ข้าวหอม");
  await cartCount(second, 2);
  await cartCount(page, 2);
});

test("แก้จำนวนออเดอร์ new แล้วยอดเปลี่ยน; หลังร้านรับเรื่องปุ่มแก้หายไป", async ({ page }) => {
  const o = await orderFor(shopId, fish, 3500, 1);
  await page.goto(o.path);
  await page.getByRole("button", { name: "แก้ออเดอร์" }).click();
  await page.getByRole("button", { name: "เพิ่มจำนวน น้ำปลา" }).click();
  await page.getByLabel("เพิ่มสินค้าในออเดอร์").fill("ข้าว");
  await page.getByRole("button", { name: "ค้นหา" }).click();
  await page.getByRole("button", { name: "เพิ่ม ข้าวหอม" }).click();
  await expect(page.getByTestId("new-total")).toHaveText("฿270");
  await page.getByRole("button", { name: "บันทึกการแก้ไข" }).click();
  await expect(page.getByTestId("total")).toHaveText("฿270");
  await expect(page.getByText(o.number)).toBeVisible();
  await cartCount(page, 0);

  await confirmOrder({ shopId, userId: staffId, name: "" }, { id: o.orderId, version: 2, shippingSatang: 5000 });
  await page.reload();
  await expect(page.getByText("ร้านรับเรื่องแล้ว").first()).toBeVisible();
  await expect(page.getByTestId("total")).toHaveText("฿320");
  await expect(page.getByRole("button", { name: "แก้ออเดอร์" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "ยกเลิกออเดอร์" })).toHaveCount(0);
});

test("ยกเลิกออเดอร์ต้องยืนยันก่อน", async ({ page }) => {
  const o = await orderFor(shopId, rice, 20000);
  await page.goto(o.path);
  await page.getByRole("button", { name: "ยกเลิกออเดอร์" }).click();
  await page.getByRole("button", { name: "ยืนยันยกเลิก" }).click();
  await expect(page.getByRole("heading", { name: "ยกเลิก" })).toBeVisible();
});

test("ลิงก์ผิดเปิดไม่ได้ และ header ความปลอดภัยครบ", async ({ page, request }) => {
  const o = await orderFor(shopId, fish, 3500);
  for (const path of [`/o/${o.orderId}/x`, `/o/${o.number}/${o.token}`]) expect((await page.goto(path))!.status()).toBe(404);
  const order = (await request.get(o.path)).headers();
  expect(order["x-robots-tag"]).toContain("noindex");
  expect(order["cache-control"]).toContain("no-store");
  const home = (await request.get("/")).headers();
  expect(home).toMatchObject({ "x-frame-options": "DENY", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" });
  expect(home["content-security-policy"]).toContain("frame-ancestors 'none'");
});

test("คำตอบหายหลังสั่งสำเร็จ แล้วสั่งใหม่จากแท็บอื่น: ได้ออเดอร์เดียว", async ({ page, context }) => {
  await page.goto("/");
  await addFromCard(page, "น้ำปลา");
  await page.goto("/checkout");
  await fillRecipient(page);
  // The server handles the order, but the answer never reaches the browser.
  await page.route("**/checkout", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fetch();
    await route.abort();
  });
  await page.getByRole("button", { name: /ส่งออเดอร์/ }).click();
  await expect(page.getByText("ส่งไม่สำเร็จ")).toBeVisible();
  await page.close();

  const again = await context.newPage();
  await again.goto("/checkout");
  await fillRecipient(again);
  await again.getByRole("button", { name: /ส่งออเดอร์/ }).click();
  await expect(again).toHaveURL(/\/o\//);
  expect((await listOrders(shopId, {})).orders).toHaveLength(1);
});

test("ตรวจราคาใหม่ไม่ได้ระหว่างสั่ง: บอกเหตุผลและลองใหม่ได้โดยข้อมูลที่กรอกไม่หาย", async ({ page, context }) => {
  await page.goto("/");
  await addFromCard(page, "น้ำปลา");
  await page.goto("/checkout");
  await fillRecipient(page);
  await page.route("**/checkout", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  const other = await context.newPage();
  await other.goto("/");
  await addFromCard(other, "ข้าวหอม");
  await expect(page.getByText("ติดต่อร้านไม่ได้")).toBeVisible();
  await page.unroute("**/checkout");
  await page.getByRole("button", { name: "ลองอีกครั้ง" }).click();
  await expect(page.getByTestId("total")).toHaveText("฿235");
  await expect(page.getByLabel("ชื่อผู้รับ")).toHaveValue(/สมใจ/);
});

test("สั่งเกินที่ stock มี: ตะกร้าให้ลดก่อน หน้าสั่งซื้อและหน้าแก้ออเดอร์ก็เช็ก", async ({ page }) => {
  const stock = await fakeStock({ FISH: 2 }, { "FISH/ขวด": 1 });
  try {
    await patchVariant(fish, { stockSku: "FISH", stockUnit: "ขวด" });
    await page.goto("/");
    for (let i = 0; i < 3; i++) await addFromCard(page, "น้ำปลา");
    await page.goto("/cart");
    await expect(page.getByText("สั่งได้ไม่เกิน 2")).toBeVisible();
    await expect(page.getByRole("link", { name: "กรอกข้อมูลจัดส่ง" })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.getByRole("button", { name: "ลด น้ำปลา เหลือ 2" }).click();
    await page.getByRole("link", { name: "กรอกข้อมูลจัดส่ง" }).click();
    await fillRecipient(page);
    await expect(page.getByTestId("total")).toHaveText("฿70");

    stock.have.FISH = 1;
    await page.getByRole("button", { name: /ส่งออเดอร์/ }).click();
    const notice = page.getByRole("alert").filter({ hasText: "ของเหลือไม่พอ" });
    await expect(notice).toContainText("น้ำปลา (ขวด) สั่งได้ไม่เกิน 1");
    await expect(page.getByLabel("ชื่อผู้รับ")).toHaveValue("สมใจ ใจดี");
    await expect(page.getByRole("button", { name: /ส่งออเดอร์/ })).toBeDisabled();
    await notice.getByRole("link", { name: "กลับไปปรับจำนวน" }).click();
    await page.getByRole("button", { name: "ลด น้ำปลา เหลือ 1" }).click();
    await page.getByRole("link", { name: "กรอกข้อมูลจัดส่ง" }).click();
    await fillRecipient(page);
    await page.getByRole("button", { name: /ส่งออเดอร์/ }).click();
    await expect(page).toHaveURL(/\/o\//);

    await page.getByRole("button", { name: "แก้ออเดอร์" }).click();
    await page.getByRole("button", { name: "เพิ่มจำนวน น้ำปลา" }).click();
    await expect(page.getByText("สั่งได้ไม่เกิน 1")).toBeVisible();
    await expect(page.getByRole("button", { name: "บันทึกการแก้ไข" })).toBeDisabled();
    await page.getByRole("button", { name: "ลด น้ำปลา เหลือ 1" }).click();
    await expect(page.getByRole("button", { name: "บันทึกการแก้ไข" })).toBeEnabled();
  } finally {
    await stock.stop();
  }
});
