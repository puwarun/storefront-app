import { randomUUID } from "node:crypto";
import { beforeEach, expect, test } from "vitest";
import type { Staff } from "@/auth/session";
import { withTx } from "@/db/client";
import { orderEvents } from "@/db/schema";
import { canMove, type OrderStatus } from "@/domain/order-status";
import { cancelOrder, confirmOrder, getOrder, getOrderLink, listOrders, renewOrderLink, setShipping, shipOrder } from "@/services/order-admin";
import { editOrder, getCustomerOrder, placeOrder } from "@/services/orders";
import { resetDb, seedProduct, seedShop } from "./helpers";

let staff: Staff;
let variantId: string;
beforeEach(async () => {
  await resetDb();
  const { shopId, staffId } = await seedShop();
  staff = { shopId, userId: staffId, name: "พนักงาน" };
  variantId = (await seedProduct(shopId, { variants: [{ name: "ขวด", sku: "A", priceSatang: 5000 }] })).variantIds[0]!;
});

const cart = (quantity = 1) => ({ lines: [{ variantId, quantity }], seen: [{ variantId, priceSatang: 5000 }] });
async function place(over: { name?: string; phone?: string } = {}) {
  const recipient = { name: "สมใจ", phone: "0812345678", address: "ที่อยู่", ...over };
  const o = await placeOrder({ shopId: staff.shopId, ip: null }, { ...cart(), recipient, idempotencyKey: randomUUID() });
  if (o.status !== "ok") throw new Error("not placed");
  const edit = (version: number, quantity = 2) => editOrder({ shopId: staff.shopId }, { orderId: o.orderId, token: o.token, version, ...cart(quantity), recipient });
  return { ...o, id: o.orderId, edit };
}

test("canMove ตรง spec ทุกคู่", () => {
  const statuses: OrderStatus[] = ["new", "confirmed", "shipped", "cancelled"];
  const allowed = statuses.flatMap((from) => statuses.filter((to) => canMove(from, to)).map((to) => `${from}>${to}`));
  expect(allowed.sort()).toEqual(["confirmed>cancelled", "confirmed>shipped", "new>cancelled", "new>confirmed"]);
});

test("รับเรื่อง ส่งแล้ว และประวัติบอกว่าใครทำ", async () => {
  const o = await place();
  await confirmOrder(staff, { id: o.id, version: 1, shippingSatang: 4000 });
  await setShipping(staff, { id: o.id, version: 2, shippingSatang: 6000 });
  await shipOrder(staff, { id: o.id, version: 3 });
  const order = (await getOrder(staff.shopId, o.id))!;
  expect(order).toMatchObject({ status: "shipped", itemsSatang: 5000, shippingSatang: 6000 });
  expect(order.events.map((e) => [e.kind, e.actorName])).toEqual([
    ["placed", null], ["confirmed", "พนักงาน"], ["shipping_changed", "พนักงาน"], ["shipped", "พนักงาน"],
  ]);
  expect(order.events[2]!.detail).toEqual({ from: 4000, to: 6000 });
  expect(await getCustomerOrder(staff.shopId, o.id, o.token)).toMatchObject({ status: "shipped", shippingSatang: 6000 });
  for (const act of [
    () => confirmOrder(staff, { id: o.id, version: 4, shippingSatang: 0 }),
    () => cancelOrder(staff, { id: o.id, version: 4, reason: "x" }),
    () => shipOrder(staff, { id: o.id, version: 4 }),
  ]) {
    await expect(act()).rejects.toMatchObject({ code: "BAD_STATUS" });
  }
});

test("ส่งของก่อนรับเรื่องไม่ได้", async () => {
  const o = await place();
  await expect(shipOrder(staff, { id: o.id, version: 1 })).rejects.toMatchObject({ code: "BAD_STATUS" });
});

test("ลูกค้าแก้ก่อน แล้วร้านรับเรื่องด้วย version เก่าถูกปฏิเสธ", async () => {
  const o = await place();
  await o.edit(1);
  await expect(confirmOrder(staff, { id: o.id, version: 1, shippingSatang: 0 })).rejects.toMatchObject({ code: "STALE" });
  await confirmOrder(staff, { id: o.id, version: 2, shippingSatang: 0 });
  await expect(o.edit(3)).rejects.toMatchObject({ code: "LOCKED" });
});

test("ร้านรับเรื่องพร้อมกับลูกค้าแก้: สำเร็จฝั่งเดียว", async () => {
  for (let i = 0; i < 5; i++) {
    const o = await place();
    const [confirm, edit] = await Promise.allSettled([confirmOrder(staff, { id: o.id, version: 1, shippingSatang: 0 }), o.edit(1)]);
    expect([confirm.status, edit.status].sort()).toEqual(["fulfilled", "rejected"]);
    const order = (await getOrder(staff.shopId, o.id))!;
    expect([order.status, order.itemsSatang]).toEqual(confirm.status === "fulfilled" ? ["confirmed", 5000] : ["new", 10000]);
  }
});

test("แก้ค่าส่งหลัง shipped ไม่ได้ และยกเลิกโดยไม่มีเหตุผลไม่ได้", async () => {
  const o = await place();
  await expect(cancelOrder(staff, { id: o.id, version: 1, reason: "  " })).rejects.toMatchObject({ code: "NO_REASON" });
  await confirmOrder(staff, { id: o.id, version: 1, shippingSatang: 0 });
  await shipOrder(staff, { id: o.id, version: 2 });
  await expect(setShipping(staff, { id: o.id, version: 3, shippingSatang: 1 })).rejects.toMatchObject({ code: "BAD_STATUS" });

  const p = await place();
  await cancelOrder(staff, { id: p.id, version: 1, reason: "ของหมด" });
  expect((await getOrder(staff.shopId, p.id))!.events.at(-1)).toMatchObject({ kind: "cancelled", detail: { reason: "ของหมด" } });
});

test("ออกลิงก์ใหม่แล้วลิงก์เก่าใช้ไม่ได้", async () => {
  const o = await place();
  expect(await getOrderLink(staff, o.id)).toBe(`http://127.0.0.1:3400/o/${o.id}/${o.token}`);
  const fresh = (await renewOrderLink(staff, o.id)).split("/").at(-1)!;
  expect(await getCustomerOrder(staff.shopId, o.id, o.token)).toBeNull();
  expect(await getCustomerOrder(staff.shopId, o.id, fresh)).not.toBeNull();
  expect(JSON.stringify(await withTx((tx) => tx.select().from(orderEvents)))).not.toContain(fresh);
});

test("พนักงานร้าน A เปิดออเดอร์ร้าน B ไม่ได้", async () => {
  const o = await place();
  const b = await seedShop("b");
  const outsider = { shopId: b.shopId, userId: b.staffId, name: "คนนอก" };
  const notFound = { code: "NOT_FOUND" };
  expect(await getOrder(b.shopId, o.id)).toBeNull();
  expect(await getOrder(staff.shopId, "not-a-uuid")).toBeNull();
  expect((await listOrders(b.shopId, {})).orders).toEqual([]);
  await expect(confirmOrder(outsider, { id: o.id, version: 1, shippingSatang: 0 })).rejects.toMatchObject(notFound);
  await expect(cancelOrder(outsider, { id: o.id, version: 1, reason: "x" })).rejects.toMatchObject(notFound);
  await expect(getOrderLink(outsider, o.id)).rejects.toMatchObject(notFound);
  await expect(renewOrderLink(outsider, o.id)).rejects.toMatchObject(notFound);
});

test("รายการออเดอร์: กรองสถานะ ค้นเลขหรือเบอร์ และนับออเดอร์ใหม่", async () => {
  const a = await place({ phone: "0811111111" });
  const b = await place({ phone: "0822222222" });
  await confirmOrder(staff, { id: a.id, version: 1, shippingSatang: 1000 });
  const ids = async (f: Parameters<typeof listOrders>[1]) => (await listOrders(staff.shopId, f)).orders.map((o) => o.id);
  expect(await ids({})).toEqual([b.id, a.id]);
  expect(await ids({ status: "confirmed" })).toEqual([a.id]);
  expect(await ids({ q: b.number.slice(-4).toLowerCase() })).toContain(b.id);
  expect(await ids({ q: "081-111" })).toEqual([a.id]);
  expect(await ids({ q: "%" })).toEqual([]);
  expect(await listOrders(staff.shopId, {})).toMatchObject({ newCount: 1, hasMore: false, orders: [{ totalSatang: 5000 }, { totalSatang: 6000 }] });
});
