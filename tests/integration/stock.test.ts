import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Staff } from "@/auth/session";
import { withTx } from "@/db/client";
import { orders, variants } from "@/db/schema";
import { getStaffProduct, saveProduct, setInStock } from "@/services/catalog";
import { cancelOrder, confirmOrder, getOrder, listOrders, shipOrder } from "@/services/order-admin";
import { cancelByCustomer, editOrder, placeOrder, quote } from "@/services/orders";
import { checkStockLinks, resolveStuck, returnDue, syncStock } from "@/services/stock";
import { FAKE_STOCK, fakeStock } from "../fake-stock";
import { resetDb, seedProduct, seedShop } from "./helpers";

let staff: Staff;
let ids: string[];
let productId: string;
let stock: Awaited<ReturnType<typeof fakeStock>>;
beforeEach(async () => {
  Object.assign(process.env, FAKE_STOCK);
  await resetDb();
  const { shopId, staffId } = await seedShop();
  staff = { shopId, userId: staffId, name: "พนักงาน" };
  ({ variantIds: ids, productId } = await seedProduct(shopId, { variants: [
    { name: "ขวด", sku: "A", priceSatang: 5000 }, { name: "ลัง", sku: "A12", priceSatang: 5000 }, { name: "ไม่จับคู่", sku: "FREE", priceSatang: 5000 },
  ] }));
  await link(ids[0]!, "SKU-A", "ขวด");
  await link(ids[1]!, "SKU-A", "ลัง");
  stock = await fakeStock({ "SKU-A": 10 }, { "SKU-A/ขวด": 1, "SKU-A/ลัง": 12 });
});
afterEach(async () => {
  await stock.stop();
  delete process.env.STOCK_URL;
  delete process.env.STOCK_KEY;
});

const link = (id: string, stockSku: string | null, stockUnit: string | null) => withTx((tx) => tx.update(variants).set({ stockSku, stockUnit }).where(eq(variants.id, id)));
const inStock = async () => (await getStaffProduct(staff.shopId, productId))!.variants.map((v) => v.inStock);
const row = async (id: string) => (await withTx((tx) => tx.select().from(orders).where(eq(orders.id, id))))[0]!;
const later = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const cart = (quantity: number, variantId = ids[0]!) => ({ lines: [{ variantId, quantity }], seen: [{ variantId, priceSatang: 5000 }] });
const recipient = { name: "สมใจ", phone: "0812345678", address: "ที่อยู่" };
async function place(quantity = 2, variantId = ids[0]!) {
  const o = await placeOrder({ shopId: staff.shopId, ip: null }, { ...cart(quantity, variantId), recipient, idempotencyKey: randomUUID() });
  if (o.status !== "ok") throw new Error("not placed");
  return { ...o, id: o.orderId };
}
const confirm = (id: string, version = 1) => confirmOrder(staff, { id, version, shippingSatang: 0 });
const cancel = (id: string, version: number) => cancelOrder(staff, { id, version, reason: "x" });

test("รับเรื่องตัดสต๊อกตามที่จับคู่ และประวัติบอกเลขเอกสาร", async () => {
  const o = await place(3);
  await confirm(o.id);
  expect(stock.calls.at(-1)).toEqual({ path: "/api/shop/issue", body: { ref: o.id, seq: 1, number: o.number, lines: [{ sku: "SKU-A", unit: "ขวด", qty: 3 }] } });
  expect(stock.have["SKU-A"]).toBe(7);
  const order = (await getOrder(staff.shopId, o.id))!;
  expect(order).toMatchObject({ status: "confirmed", stockState: "taken" });
  expect(order.events.at(-1)!.detail).toMatchObject({ stockDoc: "IS26-00001" });
  await shipOrder(staff, { id: o.id, version: 2 });
  await returnDue(later(60));
  expect(stock.have["SKU-A"]).toBe(7);
});

test("ของไม่พอรับเรื่องไม่ได้ ออเดอร์ยังรออยู่และลูกค้ายังแก้ได้", async () => {
  stock.have["SKU-A"] = 11;
  const o = await place(11);
  stock.have["SKU-A"] = 10; // someone else took one before the shop accepted
  await expect(confirm(o.id)).rejects.toMatchObject({ name: "UserError", message: expect.stringContaining("ของไม่พอ: SKU-A") });
  expect(await row(o.id)).toMatchObject({ status: "new", version: 1 });
  await editOrder({ shopId: staff.shopId }, { orderId: o.id, token: o.token, version: 1, ...cart(10), recipient });
  await confirm(o.id, 2);
  expect(stock.have["SKU-A"]).toBe(0);
});

test("ไม่มีสินค้าที่จับคู่ ไม่เรียก stock เลย แม้ stock ปิดอยู่", async () => {
  await stock.stop();
  const o = await place(1, ids[2]);
  await confirm(o.id);
  await cancel(o.id, 2);
  expect(await row(o.id)).toMatchObject({ status: "cancelled", stockState: null });
  await stock.start();
  expect(stock.calls).toEqual([]);
});

test("stock ปิดอยู่: สั่งได้ รับเรื่องไม่ได้ กลับมาแล้วรับได้", async () => {
  await stock.stop();
  const o = await place();
  await expect(confirm(o.id)).rejects.toMatchObject({ name: "UserError", code: "STOCK_DOWN" });
  expect((await row(o.id)).status).toBe("new");
  await stock.start();
  await confirm(o.id);
  expect(stock.have["SKU-A"]).toBe(8);
});

test("จับคู่ไว้แต่ไม่ได้ตั้งค่าเชื่อม รับเรื่องไม่ได้", async () => {
  const o = await place();
  delete process.env.STOCK_URL;
  await expect(confirm(o.id)).rejects.toMatchObject({ code: "STOCK_OFF" });
});

test("ยกเลิกหลังรับเรื่องคืนของครั้งเดียว", async () => {
  const o = await place(4);
  await confirm(o.id);
  await cancel(o.id, 2);
  await returnDue();
  await returnDue(later(60));
  expect(stock.have["SKU-A"]).toBe(10);
  expect(await row(o.id)).toMatchObject({ stockState: "returned", stockError: null });
  expect(stock.calls.filter((c) => c.path === "/api/shop/return")).toHaveLength(1);
  expect(stock.calls.at(-1)!.body).toMatchObject({ ref: o.id, final: true });
});

test("ยกเลิกตอน stock ปิด: ยกเลิกสำเร็จ แล้วคืนให้เองเมื่อกลับมา", async () => {
  const o = await place(4);
  await confirm(o.id);
  await stock.stop();
  await cancel(o.id, 2);
  await returnDue();
  expect(await row(o.id)).toMatchObject({ status: "cancelled", stockState: "returning", stockError: expect.any(String) });
  await stock.start();
  await returnDue(later(2));
  expect(stock.have["SKU-A"]).toBe(10);
});

test("คำตอบหายหลังตัดไปแล้ว: กดซ้ำไม่ตัดซ้ำ", async () => {
  const o = await place(4);
  stock.flags.loseAnswers = true;
  await expect(confirm(o.id)).rejects.toMatchObject({ code: "STOCK_DOWN" });
  stock.flags.loseAnswers = false;
  expect(stock.have["SKU-A"]).toBe(6);
  await confirm(o.id);
  expect(stock.have["SKU-A"]).toBe(6);
});

test("คำตอบหายแล้วลูกค้ายกเลิก หรือร้านไม่กดต่อ: ของกลับมาครบ", async () => {
  const [a, b] = [await place(4), await place(3)];
  stock.flags.loseAnswers = true;
  for (const o of [a, b]) await expect(confirm(o.id)).rejects.toMatchObject({ code: "STOCK_DOWN" });
  stock.flags.loseAnswers = false;
  await cancelByCustomer({ shopId: staff.shopId }, { orderId: a.id, token: a.token, version: 1 });
  await returnDue();
  expect(stock.have["SKU-A"]).toBe(7);
  await returnDue(later(3));
  expect(stock.have["SKU-A"]).toBe(10);
  expect(await row(b.id)).toMatchObject({ status: "new", stockState: null });
  await confirm(b.id);
  expect(stock.have["SKU-A"]).toBe(7);
});

test("ระหว่างรอคืนของจากครั้งก่อน กดรับเรื่องไม่ได้", async () => {
  const o = await place();
  await withTx((tx) => tx.update(orders).set({ stockState: "returning", stockTryAt: later(1) }).where(eq(orders.id, o.id)));
  await expect(confirm(o.id)).rejects.toMatchObject({ code: "STOCK_BUSY" });
});

test("กดรับเรื่องสองจอพร้อมกันตัดครั้งเดียว", async () => {
  const o = await place(4);
  const both = await Promise.allSettled([confirm(o.id), confirm(o.id)]);
  expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  expect([stock.have["SKU-A"], (await row(o.id)).stockState]).toEqual([6, "taken"]);
});

test("มีของ/ของหมดตาม stock เฉพาะที่จับคู่ และแก้เองไม่ได้", async () => {
  await setInStock(staff.shopId, ids[2]!, false);
  await syncStock();
  expect(await inStock()).toEqual([true, false, false]);
  stock.have["SKU-A"] = 12;
  await syncStock();
  expect(await inStock()).toEqual([true, true, false]);
  stock.have["SKU-A"] = 0;
  await syncStock();
  expect(await inStock()).toEqual([false, false, false]);
  await expect(setInStock(staff.shopId, ids[0]!, true)).rejects.toMatchObject({ code: "FOLLOWS_STOCK" });
  await stock.stop();
  await syncStock();
  expect(await inStock()).toEqual([false, false, false]);
  await stock.start();
});

test("SKU ที่หายไปจาก stock ขึ้นของหมดพร้อมเหตุผล", async () => {
  await link(ids[0]!, "GONE", "ขวด");
  await syncStock();
  expect((await getStaffProduct(staff.shopId, productId))!.variants[0]).toMatchObject({ inStock: false, stockError: expect.stringContaining("GONE") });
});

test("บันทึกสินค้า: เก็บการจับคู่ ไม่ทับสถานะจาก stock และตรวจ SKU ที่ไม่มีจริง", async () => {
  await syncStock();
  const p = (await getStaffProduct(staff.shopId, productId))!;
  const save = (list: typeof p.variants) => saveProduct(staff.shopId, { id: productId, name: p.name, description: "", categoryId: null, variants: list });
  await save(p.variants.map((v) => ({ ...v, inStock: true })));
  expect(await inStock()).toEqual([true, false, true]);
  await save(p.variants.map((v) => ({ ...v, stockSku: null, stockUnit: null, inStock: true })));
  expect(await inStock()).toEqual([true, true, true]);
  await expect(checkStockLinks([{ stockSku: "NOPE", stockUnit: "ขวด" }])).rejects.toMatchObject({ message: expect.stringContaining("NOPE") });
  await expect(checkStockLinks([{ stockSku: "SKU-A", stockUnit: null }])).rejects.toMatchObject({ code: "HALF_LINK" });
  await checkStockLinks([{ stockSku: "SKU-A", stockUnit: "ขวด" }, { stockSku: null, stockUnit: null }]);
});

test("stock ไม่ยอมให้คืนเพราะนับไปแล้ว: หยุดลอง ขึ้นเตือน แล้วร้านตัดสินใจ", async () => {
  const stuck = async () => {
    const o = await place(2);
    await confirm(o.id);
    await cancel(o.id, 2);
    await returnDue();
    return o.id;
  };
  stock.flags.refuseReturns = true;
  const [a, b] = [await stuck(), await stuck()];
  const calls = stock.calls.length;
  await returnDue(later(60));
  expect(stock.calls).toHaveLength(calls);
  expect(await row(a)).toMatchObject({ stockState: "stuck", stockError: expect.stringContaining("ผลนับ") });
  expect((await listOrders(staff.shopId, {})).orders.map((o) => o.stockStuck)).toEqual([true, true]);
  await resolveStuck(staff, { id: a, how: "settled" });
  expect(await row(a)).toMatchObject({ stockState: "returned", stockError: null });
  await expect(resolveStuck(staff, { id: a, how: "retry" })).rejects.toMatchObject({ code: "STALE" });
  stock.flags.refuseReturns = false;
  await resolveStuck(staff, { id: b, how: "retry" });
  await returnDue();
  expect([(await row(b)).stockState, stock.have["SKU-A"]]).toEqual(["returned", 8]);
});

test("รับเรื่องไม่สำเร็จแล้วเลิกจับคู่: คืนของเก่าก่อน แล้วรับเรื่องได้", async () => {
  const o = await place(4);
  stock.flags.loseAnswers = true;
  await expect(confirm(o.id)).rejects.toMatchObject({ code: "STOCK_DOWN" });
  stock.flags.loseAnswers = false;
  await link(ids[0]!, null, null);
  await confirm(o.id);
  expect(await row(o.id)).toMatchObject({ status: "confirmed", stockState: null });
  expect(stock.have["SKU-A"]).toBe(10);
});

test("คู่ที่บันทึกไว้แล้วมีปัญหา ยังแก้ราคาได้", async () => {
  const broken = { stockSku: "GONE", stockUnit: "ขวด" };
  await checkStockLinks([broken], [broken]);
  process.env.STOCK_KEY = "wrong";
  await checkStockLinks([broken], [broken]);
  await expect(checkStockLinks([broken])).rejects.toMatchObject({ code: "BAD_KEY" });
});

test("กุญแจผิดบอกเหตุผล และไม่หลุดในข้อความ", async () => {
  process.env.STOCK_KEY = "wrong-secret";
  const o = await place();
  const error = await confirm(o.id).catch((e: Error) => e);
  expect(error).toMatchObject({ code: "BAD_KEY" });
  expect(String(error)).not.toContain("wrong-secret");
});

const two = (bottles: number, boxes: number) => ({
  lines: [{ variantId: ids[0]!, quantity: bottles }, { variantId: ids[1]!, quantity: boxes }],
  seen: [ids[0]!, ids[1]!].map((variantId) => ({ variantId, priceSatang: 5000 })),
});
const order = (over: object, idempotencyKey: string = randomUUID()) => placeOrder({ shopId: staff.shopId, ip: null }, { ...cart(1), recipient, idempotencyKey, ...over });

test("ลูกค้าสั่งเกินที่มี: ไม่เกิดออเดอร์ และบอกจำนวนที่สั่งได้", async () => {
  expect(await order(cart(11))).toMatchObject({ status: "changed", quote: { lines: [{ max: 10, available: true }] } });
  expect((await listOrders(staff.shopId, {})).orders).toEqual([]);
  expect((await quote(staff.shopId, cart(10).lines)).lines[0]!.max).toBeNull();
  expect((await order(cart(10))).status).toBe("ok");
});

test("ขวดกับลังนับรวมกันตอนสั่ง", async () => {
  stock.have["SKU-A"] = 18;
  await syncStock();
  expect(await order(two(10, 1))).toMatchObject({ status: "changed", quote: { lines: [{ max: 6 }, { max: 0 }] } });
  expect((await order(two(6, 1))).status).toBe("ok");
});

test("ลูกค้าแก้ออเดอร์เกินที่มีไม่ได้ ของเดิมยังอยู่", async () => {
  const o = await place(2);
  const edit = (quantity: number) => editOrder({ shopId: staff.shopId }, { orderId: o.id, token: o.token, version: 1, ...cart(quantity), recipient });
  expect(await edit(11)).toMatchObject({ status: "changed", quote: { lines: [{ max: 10 }] } });
  expect((await getOrder(staff.shopId, o.id))!.items[0]!.quantity).toBe(2);
  expect((await edit(10)).status).toBe("ok");
});

test("ส่งซ้ำหลังร้านรับเรื่องจนของหมด ได้ออเดอร์เดิม ไม่ใช่ของไม่พอ", async () => {
  const key = randomUUID();
  const first = await order(cart(10), key);
  if (first.status !== "ok") throw new Error("not placed");
  await confirm(first.orderId);
  expect(await order(cart(10), key)).toMatchObject({ status: "ok", orderId: first.orderId });
});

test("stock ปิด กุญแจผิด หรือสินค้าไม่จับคู่: ลูกค้าสั่งได้ไม่ติดจำนวน", async () => {
  expect((await order(cart(50, ids[2]))).status).toBe("ok");
  process.env.STOCK_KEY = "wrong";
  expect((await order(cart(50))).status).toBe("ok");
  await stock.stop();
  expect((await order(cart(50))).status).toBe("ok");
  await stock.start();
});
