import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";
import { withTx } from "@/db/client";
import { notifications, orderEvents, orders, products, variants } from "@/db/schema";
import { orderToken } from "@/lib/order-link";
import { cancelByCustomer, editOrder, getCustomerOrder, placeOrder, quote } from "@/services/orders";
import { resetDb, seedProduct, seedShop } from "./helpers";

const recipient = { name: "สมใจ", phone: "081-234-5678", address: "1 ถนนสุข กรุงเทพ 10200", note: "ฝากป้อม" };
let shopId: string;
let bottle: string;
let bag: string;

beforeEach(async () => {
  await resetDb();
  ({ shopId } = await seedShop());
  bottle = (await seedProduct(shopId, { name: "น้ำปลา", variants: [{ name: "ขวด", sku: "FISH", priceSatang: 3500 }] })).variantIds[0]!;
  bag = (await seedProduct(shopId, { name: "ข้าว", variants: [{ name: "ถุง", sku: "RICE", priceSatang: 20050 }] })).variantIds[0]!;
});

const c = (ip: string | null = null) => ({ shopId, ip });
const input = (over = {}) => ({
  lines: [{ variantId: bottle, quantity: 2 }],
  seen: [{ variantId: bottle, priceSatang: 3500 }, { variantId: bag, priceSatang: 20050 }],
  recipient,
  idempotencyKey: randomUUID(),
  ...over,
});
async function place(over = {}) {
  const result = await placeOrder(c(), input(over));
  if (result.status !== "ok") throw new Error("not placed");
  return result;
}
const all = <T>(table: T) => withTx((tx) => tx.select().from(table as typeof orders)) as Promise<Record<string, unknown>[]>;
const setPrice = (id: string, priceSatang: number) => withTx((tx) => tx.update(variants).set({ priceSatang }).where(eq(variants.id, id)));
const load = (o: { orderId: string; token: string }) => getCustomerOrder(shopId, o.orderId, o.token);

test("สั่งสำเร็จ: ยอด เลขออเดอร์ และการแจ้งเตือนถูกต้อง", async () => {
  const o = await place({ lines: [{ variantId: bottle, quantity: 2 }, { variantId: bag, quantity: 1 }, { variantId: bottle, quantity: 1 }] });
  expect(o.number).toMatch(/^\d{6}-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{4}$/);
  const thaiDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date()).slice(2).replaceAll("-", "");
  expect(o.number.slice(0, 6)).toBe(thaiDay);
  expect(await load(o)).toMatchObject({
    number: o.number, status: "new", version: 1, itemsSatang: 3 * 3500 + 20050, shippingSatang: 0,
    recipient: { ...recipient, phone: "0812345678" },
    items: [{ productName: "น้ำปลา", variantName: "ขวด", quantity: 3 }, { productName: "ข้าว", quantity: 1 }],
  });
  expect(await all(notifications)).toMatchObject([{ kind: "new", status: "pending" }]);
  expect(await all(orderEvents)).toMatchObject([{ kind: "placed", actorUserId: null }]);
});

test("seen ราคาต่ำกว่าจริงได้ changed และไม่มีออเดอร์เกิดขึ้น", async () => {
  for (const seen of [[{ variantId: bottle, priceSatang: 1 }], []]) {
    expect(await placeOrder(c(), input({ seen }))).toMatchObject({ status: "changed", quote: { itemsSatang: 7000 } });
  }
  expect(await all(orders)).toEqual([]);
  expect(await all(notifications)).toEqual([]);
});

test("ของหมด draft archived เลิกขาย และสินค้าร้านอื่น สั่งไม่ได้", async () => {
  const other = await seedShop("other");
  const v = [{ name: "x", sku: "X1", priceSatang: 100 }];
  const draft = (await seedProduct(shopId, { status: "draft", variants: v })).variantIds[0]!;
  const archived = (await seedProduct(shopId, { status: "archived" })).variantIds[0]!;
  const foreign = (await seedProduct(other.shopId)).variantIds[0]!;
  const retired = (await seedProduct(shopId)).variantIds[0]!;
  const soldOut = (await seedProduct(shopId, { variants: [{ name: "x", sku: "X2", priceSatang: 100, inStock: false }] })).variantIds[0]!;
  await withTx((tx) => tx.update(variants).set({ retiredAt: new Date() }).where(eq(variants.id, retired)));
  const unknown = randomUUID();
  const hidden = [draft, archived, foreign, retired, unknown];
  for (const id of [...hidden, soldOut]) {
    const result = await placeOrder(c(), input({ lines: [{ variantId: bottle, quantity: 1 }, { variantId: id, quantity: 1 }], seen: [{ variantId: bottle, priceSatang: 3500 }, { variantId: id, priceSatang: 100 }] }));
    expect(result.status).toBe("changed");
  }
  expect(await all(orders)).toEqual([]);
  const q = await quote(shopId, [...hidden, soldOut, bottle].map((variantId) => ({ variantId, quantity: 1 })));
  expect([...q.missing].sort()).toEqual([...hidden].sort());
  expect(q.itemsSatang).toBe(3500);
  expect(q.lines.find((l) => l.variantId === soldOut)).toMatchObject({ available: false });
});

test("ตะกร้าว่าง จำนวนนอกช่วง และข้อมูลผู้รับไม่ครบถูกปฏิเสธ", async () => {
  await expect(placeOrder(c(), input({ lines: [] }))).rejects.toMatchObject({ code: "BAD_CART" });
  for (const quantity of [0, -1, 1.5, 100]) await expect(placeOrder(c(), input({ lines: [{ variantId: bottle, quantity }] }))).rejects.toMatchObject({ code: "BAD_CART" });
  for (const bad of [{ name: " " }, { address: "" }]) await expect(placeOrder(c(), input({ recipient: { ...recipient, ...bad } }))).rejects.toMatchObject({ code: "BAD_RECIPIENT" });
  await expect(placeOrder(c(), input({ recipient: { ...recipient, phone: "12345" } }))).rejects.toMatchObject({ code: "BAD_PHONE" });
});

test("placeOrder พร้อมกันสองครั้ง key เดียวกันได้ออเดอร์เดียวและ token เดียวกัน", async () => {
  const same = input();
  const [a, b] = await Promise.all([placeOrder(c(), same), placeOrder(c(), same)]);
  expect(a).toEqual(b);
  expect(a.status).toBe("ok");
  expect(await all(orders)).toHaveLength(1);
  expect(await all(notifications)).toHaveLength(1);
  // Still the same order when the retry comes after a price change.
  await setPrice(bottle, 9900);
  expect(await placeOrder(c(), same)).toEqual(a);
});

test("key เดิมแต่ข้อมูลต่างกันถูกปฏิเสธ", async () => {
  const first = input();
  await placeOrder(c(), first);
  await expect(placeOrder(c(), { ...first, lines: [{ variantId: bottle, quantity: 3 }] })).rejects.toMatchObject({ code: "KEY_REUSED" });
});

test("แก้ชื่อและราคาสินค้าแล้วออเดอร์เก่าไม่เปลี่ยน", async () => {
  const o = await place();
  const before = await load(o);
  await setPrice(bottle, 9900);
  await withTx((tx) => tx.update(products).set({ name: "ชื่อใหม่" }));
  await withTx((tx) => tx.update(variants).set({ name: "แบบใหม่", sku: "N" }).where(eq(variants.id, bottle)));
  expect(await load(o)).toEqual(before);
});

test("แก้ออเดอร์ new: ยอดใหม่ถูก เลขเดิม version เพิ่ม และ event เก็บรายการเดิม", async () => {
  const o = await place();
  await setPrice(bottle, 4000);
  const edit = { orderId: o.orderId, token: o.token, version: 1, lines: [{ variantId: bottle, quantity: 1 }, { variantId: bag, quantity: 2 }], seen: input().seen, recipient: { ...recipient, address: "ที่อยู่ใหม่" } };
  expect(await editOrder({ shopId }, edit)).toMatchObject({ status: "changed" });
  expect(await load(o)).toMatchObject({ version: 1, itemsSatang: 7000 });

  const seen = [{ variantId: bottle, priceSatang: 4000 }, { variantId: bag, priceSatang: 20050 }];
  expect(await editOrder({ shopId }, { ...edit, seen })).toEqual(o);
  expect(await load(o)).toMatchObject({ number: o.number, version: 2, itemsSatang: 4000 + 40100, recipient: { address: "ที่อยู่ใหม่" } });
  const edited = (await all(orderEvents)).find((e) => e.kind === "edited");
  expect(edited).toMatchObject({
    actorUserId: null,
    detail: { before: { itemsSatang: 7000, recipient: { address: recipient.address }, items: [{ productName: "น้ำปลา", quantity: 2, priceSatang: 3500 }] } },
  });
  expect((await all(notifications)).map((n) => n.kind).sort()).toEqual(["edited", "new"]);
});

test("แก้หรือยกเลิกออเดอร์ confirmed ถูกปฏิเสธ และ version เก่าถูกปฏิเสธ", async () => {
  const o = await place();
  const ref = { orderId: o.orderId, token: o.token };
  const edit = { ...ref, lines: input().lines, seen: input().seen, recipient };
  await editOrder({ shopId }, { ...edit, version: 1 });
  await expect(editOrder({ shopId }, { ...edit, version: 1 })).rejects.toMatchObject({ code: "STALE" });
  await expect(cancelByCustomer({ shopId }, { ...ref, version: 1 })).rejects.toMatchObject({ code: "STALE" });
  await withTx((tx) => tx.update(orders).set({ status: "confirmed" }));
  await expect(editOrder({ shopId }, { ...edit, version: 2 })).rejects.toMatchObject({ code: "LOCKED" });
  await expect(cancelByCustomer({ shopId }, { ...ref, version: 2 })).rejects.toMatchObject({ code: "LOCKED" });
});

test("ลูกค้ายกเลิกออเดอร์ new ได้ และร้านได้รับแจ้ง", async () => {
  const o = await place();
  await cancelByCustomer({ shopId }, { orderId: o.orderId, token: o.token, version: 1 });
  expect(await load(o)).toMatchObject({ status: "cancelled" });
  expect((await all(notifications)).map((n) => n.kind).sort()).toEqual(["cancelled", "new"]);
});

test("แก้ออเดอร์เดียวได้ไม่เกิน 20 ครั้ง", async () => {
  const o = await place();
  const edit = (version: number) => editOrder({ shopId }, { orderId: o.orderId, token: o.token, version, lines: input().lines, seen: input().seen, recipient });
  for (let v = 1; v <= 20; v++) await edit(v);
  await expect(edit(21)).rejects.toMatchObject({ code: "TOO_MANY_EDITS" });
});

test("token ผิด หรือ link_version เก่า ได้ null", async () => {
  const o = await place();
  const other = await place();
  expect(await load(o)).not.toBeNull();
  for (const token of ["", "x", other.token, o.token.slice(0, -1), o.number]) expect(await load({ orderId: o.orderId, token })).toBeNull();
  expect(await load({ orderId: o.number, token: o.token })).toBeNull();
  expect(await getCustomerOrder((await seedShop("other")).shopId, o.orderId, o.token)).toBeNull();
  await expect(editOrder({ shopId }, { orderId: o.orderId, token: other.token, version: 1, lines: input().lines, seen: input().seen, recipient })).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(cancelByCustomer({ shopId }, { orderId: o.orderId, token: "x", version: 1 })).rejects.toMatchObject({ code: "NOT_FOUND" });

  await withTx((tx) => tx.update(orders).set({ linkVersion: 2 }).where(eq(orders.id, o.orderId)));
  expect(await load(o)).toBeNull();
  expect(await load({ orderId: o.orderId, token: orderToken(o.orderId, 2) })).not.toBeNull();
  expect(JSON.stringify(await all(orders))).not.toContain(o.token);
});

test("ครั้งที่ 31 ในชั่วโมงเดียวกันจาก IP เดิมถูกปฏิเสธ", async () => {
  const from = (ip: string | null) => placeOrder(c(ip), input());
  await Promise.all(Array.from({ length: 30 }, () => from("203.0.113.9")));
  await expect(from("203.0.113.9")).rejects.toMatchObject({ code: "TOO_MANY_ORDERS" });
  await expect(from("203.0.113.10")).resolves.toMatchObject({ status: "ok" });
  await expect(from(null)).resolves.toMatchObject({ status: "ok" });
});
