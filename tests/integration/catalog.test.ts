import { eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";
import { withTx } from "@/db/client";
import { orderItems, orders, products, variants } from "@/db/schema";
import {
  getPublicProduct, getStaffProduct, listCards, listCategories, listStaffProducts, saveCategories, saveProduct, searchVariants, setInStock, setProductStatus,
} from "@/services/catalog";
import { resetDb, seedProduct, seedShop } from "./helpers";

let shopId: string;
beforeEach(async () => {
  await resetDb();
  ({ shopId } = await seedShop());
});

const input = (over = {}) => ({
  name: "น้ำปลา",
  description: "",
  categoryId: null,
  variants: [{ name: "ขวด", sku: "FISH-1", priceSatang: 3500, inStock: true }],
  ...over,
});
const slugOf = async (id: string) => (await getStaffProduct(shopId, id))!.slug;

async function order(variantId: string) {
  await withTx(async (tx) => {
    const [o] = await tx.insert(orders)
      .values({ shopId, number: "N1", idempotencyKey: "k", payloadHash: "h", recipientName: "n", phone: "0", address: "a" })
      .returning({ id: orders.id });
    await tx.insert(orderItems).values({ shopId, orderId: o!.id, variantId, productName: "p", variantName: "v", sku: "s", priceSatang: 1, quantity: 1, position: 0 });
  });
}

test("listCards และ getPublicProduct ไม่เห็น draft, archived และแบบที่เลิกขาย", async () => {
  await seedProduct(shopId, { name: "ร่าง", status: "draft" });
  await seedProduct(shopId, { name: "เก็บ", status: "archived" });
  const { variantIds } = await seedProduct(shopId, {
    name: "ขาย",
    variants: [{ name: "เก่า", sku: "OLD", priceSatang: 100 }, { name: "ใหม่", sku: "NEW", priceSatang: 900 }],
  });
  await withTx((tx) => tx.update(variants).set({ retiredAt: new Date() }).where(eq(variants.id, variantIds[0]!)));

  const { cards } = await listCards(shopId, {});
  expect(cards.map((c) => c.name)).toEqual(["ขาย"]);
  expect(cards[0]).toMatchObject({ fromSatang: 900, singleVariantId: variantIds[1], soldOut: false });
  expect((await getPublicProduct(shopId, cards[0]!.slug))!.variants.map((v) => v.name)).toEqual(["ใหม่"]);
  for (const p of await withTx((tx) => tx.select().from(products))) {
    if (p.status !== "published") expect(await getPublicProduct(shopId, p.slug)).toBeNull();
  }
  expect(await searchVariants(shopId, "OLD")).toEqual([]);
});

test('ค้นด้วยชื่อบางส่วนและ SKU เจอ; ค้น "%" ไม่ได้ทุกสินค้า', async () => {
  await seedProduct(shopId, { name: "น้ำปลาแท้", variants: [{ name: "ขวด", sku: "FISH-700", priceSatang: 1 }] });
  await seedProduct(shopId, { name: "ข้าวหอม", variants: [{ name: "ถุง", sku: "RICE_5", priceSatang: 1 }] });
  const names = async (q: string) => (await listCards(shopId, { q })).cards.map((c) => c.name);
  expect(await names("ปลา")).toEqual(["น้ำปลาแท้"]);
  expect(await names("fish")).toEqual(["น้ำปลาแท้"]);
  expect(await names("%")).toEqual([]);
  expect(await names("_")).toEqual(["ข้าวหอม"]);
  expect(await names("\\")).toEqual([]);
  expect((await searchVariants(shopId, "ข้าว")).map((v) => v.variantName)).toEqual(["ถุง"]);
});

test("singleVariantId เป็น null เมื่อมีหลายแบบ และ fromSatang คือราคาต่ำสุดของแบบที่มีของ", async () => {
  await seedProduct(shopId, {
    variants: [{ name: "เล็ก", sku: "S", priceSatang: 100, inStock: false }, { name: "ใหญ่", sku: "L", priceSatang: 500 }, { name: "ลัง", sku: "XL", priceSatang: 900 }],
  });
  expect((await listCards(shopId, {})).cards[0]).toMatchObject({ singleVariantId: null, fromSatang: 500, soldOut: false });
  for (const v of await withTx((tx) => tx.select().from(variants))) await setInStock(shopId, v.id, false);
  expect((await listCards(shopId, {})).cards[0]).toMatchObject({ fromSatang: 100, soldOut: true });
});

test("หน้าละ 24 และกรองตามหมวด", async () => {
  for (let i = 0; i < 25; i++) await seedProduct(shopId);
  const first = await listCards(shopId, {});
  const second = await listCards(shopId, { page: 2 });
  expect([first.cards.length, first.hasMore, second.cards.length, second.hasMore]).toEqual([24, true, 1, false]);
  expect(new Set([...first.cards, ...second.cards].map((c) => c.slug)).size).toBe(25);

  await saveCategories(shopId, [{ name: "ของแห้ง" }]);
  const [category] = await listCategories(shopId);
  const id = await saveProduct(shopId, input({ categoryId: category!.id }));
  await setProductStatus(shopId, id, "published");
  expect((await listCards(shopId, { categoryId: category!.id })).cards.map((c) => c.name)).toEqual(["น้ำปลา"]);
});

test("สินค้าใหม่เป็นร่าง และเผยแพร่แล้วลูกค้าเห็น", async () => {
  const id = await saveProduct(shopId, input());
  expect((await listCards(shopId, {})).cards).toEqual([]);
  await setProductStatus(shopId, id, "published");
  expect((await listCards(shopId, {})).cards).toHaveLength(1);
});

test("เผยแพร่สินค้าที่ไม่มีแบบที่ขายอยู่ไม่ได้", async () => {
  const { productId } = await seedProduct(shopId, { status: "draft" });
  await withTx((tx) => tx.update(variants).set({ retiredAt: new Date() }));
  await expect(setProductStatus(shopId, productId, "published")).rejects.toMatchObject({ code: "NO_VARIANT" });
  await expect(saveProduct(shopId, input({ variants: [] }))).rejects.toMatchObject({ code: "NO_VARIANT" });
});

test("ลบแบบที่เคยถูกสั่ง กลายเป็นเลิกขายและ SKU ใช้ซ้ำไม่ได้", async () => {
  const id = await saveProduct(shopId, input());
  const [sold] = (await getStaffProduct(shopId, id))!.variants;
  await order(sold!.id);
  await saveProduct(shopId, input({ id, variants: [{ name: "ลัง", sku: "FISH-12", priceSatang: 40000, inStock: true }] }));
  expect((await getStaffProduct(shopId, id))!.variants.map((v) => v.sku)).toEqual(["FISH-12"]);
  expect(await withTx((tx) => tx.select().from(variants).where(eq(variants.id, sold!.id)))).toMatchObject([{ retiredAt: expect.any(Date) }]);
  await expect(saveProduct(shopId, input())).rejects.toMatchObject({ code: "SKU_TAKEN" });

  // Never ordered: really gone, and its SKU is free again.
  await saveProduct(shopId, input({ id, variants: [{ name: "ถัง", sku: "FISH-18L", priceSatang: 1, inStock: true }] }));
  await expect(saveProduct(shopId, input({ variants: [{ name: "x", sku: "FISH-12", priceSatang: 1, inStock: true }] }))).resolves.toBeTruthy();
});

test("แก้สินค้าแล้ว slug และรหัสแบบเดิมคงอยู่", async () => {
  const id = await saveProduct(shopId, input());
  const before = (await getStaffProduct(shopId, id))!;
  await saveProduct(shopId, input({ id, name: "น้ำปลาใหม่", variants: [{ ...before.variants[0]!, priceSatang: 4000 }] }));
  const after = (await getStaffProduct(shopId, id))!;
  expect(after).toMatchObject({ name: "น้ำปลาใหม่", slug: before.slug, variants: [{ id: before.variants[0]!.id, priceSatang: 4000 }] });
});

test("แก้สินค้าของร้านอื่นด้วย id จริงไม่ได้", async () => {
  const other = await seedShop("other");
  const { productId, variantIds } = await seedProduct(other.shopId, { name: "ของร้านอื่น" });
  await saveCategories(other.shopId, [{ name: "หมวดร้านอื่น" }]);
  const [category] = await listCategories(other.shopId);
  const mine = await saveProduct(shopId, input());
  const notFound = { code: "NOT_FOUND" };
  await expect(saveProduct(shopId, input({ id: productId, variants: [{ name: "x", sku: "ZZ", priceSatang: 1, inStock: true }] }))).rejects.toMatchObject(notFound);
  await expect(saveProduct(shopId, input({ id: mine, variants: [{ id: variantIds[0], name: "x", sku: "ZZ", priceSatang: 1, inStock: true }] }))).rejects.toMatchObject(notFound);
  await expect(saveProduct(shopId, input({ id: mine, categoryId: category!.id }))).rejects.toMatchObject(notFound);
  await expect(setProductStatus(shopId, productId, "archived")).rejects.toMatchObject(notFound);
  await expect(setInStock(shopId, variantIds[0]!, false)).rejects.toMatchObject(notFound);
  await expect(saveCategories(shopId, [{ id: category!.id, name: "ยึด" }])).rejects.toMatchObject(notFound);
  expect(await getStaffProduct(shopId, productId)).toBeNull();
  expect((await listStaffProducts(other.shopId))[0]).toMatchObject({ name: "ของร้านอื่น", status: "published" });
});

test("เรียงหมวดตามลำดับ และลบหมวดแล้วสินค้าอยู่ต่อแบบไม่มีหมวด", async () => {
  await saveCategories(shopId, [{ name: "ก" }, { name: "ข" }]);
  const [a, b] = await listCategories(shopId);
  const id = await saveProduct(shopId, input({ categoryId: a!.id }));
  await saveCategories(shopId, [{ id: b!.id, name: "ข2" }, { name: "ค" }]);
  expect((await listCategories(shopId)).map((c) => c.name)).toEqual(["ข2", "ค"]);
  expect(await getStaffProduct(shopId, id)).toMatchObject({ categoryId: null });
  expect(await slugOf(id)).toMatch(/^[a-z0-9-]+$/);
});

test("กรองเฉพาะสินค้าไม่มีหมวด และจำกัดจำนวนได้", async () => {
  await saveCategories(shopId, [{ name: "เครื่องปรุง" }]);
  const [category] = await listCategories(shopId);
  await setProductStatus(shopId, await saveProduct(shopId, input({ categoryId: category!.id })), "published");
  for (const name of ["ก", "ข", "ค"]) await seedProduct(shopId, { name });
  const loose = await listCards(shopId, { categoryId: null, limit: 2 });
  expect(loose.cards).toHaveLength(2);
  expect(loose.hasMore).toBe(true);
  const all = await listCards(shopId, { categoryId: null });
  expect(all.cards.map((c) => c.name).sort()).toEqual(["ก", "ข", "ค"]);
  expect(all.hasMore).toBe(false);
});
