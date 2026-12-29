import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { eq, inArray } from "drizzle-orm";
import { withTx } from "@/db/client";
import { products, variants } from "@/db/schema";
import { listCategories, saveCategories } from "@/services/catalog";
import { placeOrder } from "@/services/orders";

export { resetDb, seedProduct, seedShop } from "../integration/helpers";

export const patchVariant = (id: string, set: Partial<typeof variants.$inferInsert>) =>
  withTx((tx) => tx.update(variants).set(set).where(eq(variants.id, id)));

/** Makes a category and puts these products in it. */
export async function putInCategory(shopId: string, name: string, productIds: string[]) {
  await saveCategories(shopId, [...(await listCategories(shopId)), { name }]);
  const categoryId = (await listCategories(shopId)).find((c) => c.name === name)!.id;
  await withTx((tx) => tx.update(products).set({ categoryId }).where(inArray(products.id, productIds)));
}

export const recipient = { name: "สมใจ ใจดี", phone: "081-234-5678", address: "1 ถนนสุข กรุงเทพ 10200" };

export async function orderFor(shopId: string, variantId: string, priceSatang: number, quantity = 1) {
  const o = await placeOrder({ shopId, ip: null }, { lines: [{ variantId, quantity }], seen: [{ variantId, priceSatang }], recipient, idempotencyKey: randomUUID() });
  if (o.status !== "ok") throw new Error("not placed");
  return { ...o, path: `/o/${o.orderId}/${o.token}` };
}

export async function fillRecipient(page: Page) {
  await page.getByLabel("ชื่อผู้รับ").fill(recipient.name);
  await page.getByLabel("เบอร์โทร").fill(recipient.phone);
  await page.getByLabel("ที่อยู่จัดส่ง").fill(recipient.address);
}

export const cartCount = (page: Page, n: number) => expect(page.getByRole("link", { name: `ตะกร้า ${n} ชิ้น` })).toBeVisible();
export const addFromCard = (page: Page, name: string) => page.getByRole("button", { name: `ใส่ตะกร้า ${name}` }).click();
