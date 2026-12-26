import { randomUUID } from "node:crypto";
import { beforeEach, expect, test, vi } from "vitest";
import { withTx } from "@/db/client";
import { notifications } from "@/db/schema";
import { mailerFromEnv, type Mail } from "@/lib/mailer";
import { retryNotification, sendDue } from "@/services/notifications";
import { getOrder } from "@/services/order-admin";
import { cancelByCustomer, editOrder, getCustomerOrder, placeOrder } from "@/services/orders";
import { resetDb, seedProduct, seedShop } from "./helpers";

const recipient = { name: "สมใจลับ", phone: "0812345678", address: "บ้านลับ 99", note: "หมายเหตุลับ" };
let shopId: string;
let staffId: string;
let variantId: string;
beforeEach(async () => {
  await resetDb();
  ({ shopId, staffId } = await seedShop());
  variantId = (await seedProduct(shopId, { variants: [{ name: "ขวด", sku: "A", priceSatang: 125000 }] })).variantIds[0]!;
});

const cart = (quantity: number) => ({ lines: [{ variantId, quantity }], seen: [{ variantId, priceSatang: 125000 }], recipient });
async function place() {
  const o = await placeOrder({ shopId, ip: null }, { ...cart(1), idempotencyKey: randomUUID() });
  if (o.status !== "ok") throw new Error("not placed");
  return o;
}
const rows = () => withTx((tx) => tx.select().from(notifications));
const inMinutes = (m: number) => new Date(Date.now() + m * 60_000);
const down = () => Promise.reject(Object.assign(new Error("535 rejected: password hunter2-hunter2"), { code: "EAUTH", responseCode: 535 }));

test("หัวเรื่องและลิงก์ถูกต้องทั้งสามแบบ และเนื้อเมลไม่มีชื่อ เบอร์ ที่อยู่ และหมายเหตุของลูกค้า", async () => {
  const mails: Mail[] = [];
  const send = async (m: Mail) => void mails.push(m);
  const o = await place();
  expect(await sendDue(send)).toEqual({ sent: 1, failed: 0 });
  await editOrder({ shopId }, { orderId: o.orderId, token: o.token, version: 1, ...cart(2) });
  await sendDue(send);
  await cancelByCustomer({ shopId }, { orderId: o.orderId, token: o.token, version: 2 });
  await sendDue(send);
  expect(mails.map((m) => m.subject)).toEqual([`ออเดอร์ใหม่ ${o.number} ฿1,250`, `ลูกค้าแก้ออเดอร์ ${o.number}`, `ลูกค้ายกเลิกออเดอร์ ${o.number}`]);
  expect(mails[1]!.text).toContain("฿2,500");
  for (const m of mails) {
    expect(m.text).toContain(`http://127.0.0.1:3400/admin/orders/${o.orderId}`);
    for (const secret of [...Object.values(recipient), o.token]) expect(m.subject + m.text).not.toContain(secret);
  }
  expect(await sendDue(send)).toEqual({ sent: 0, failed: 0 });
});

test("ส่งไม่ได้: ออเดอร์ยังอยู่ นัดลองใหม่ และครบ 5 ครั้งเป็น failed", async () => {
  const o = await place();
  const send = vi.fn(down);
  let clock = 1;
  for (const wait of [1, 5, 30, 120]) {
    expect(await sendDue(send, inMinutes(clock))).toEqual({ sent: 0, failed: 1 });
    expect(await sendDue(send, inMinutes(clock + wait - 0.5))).toEqual({ sent: 0, failed: 0 });
    clock += wait + 0.1;
  }
  expect(await rows()).toMatchObject([{ status: "pending", attempts: 4 }]);
  await sendDue(send, inMinutes(clock));
  expect(send).toHaveBeenCalledTimes(5);
  expect(await rows()).toMatchObject([{ status: "failed", attempts: 5 }]);
  expect(await getCustomerOrder(shopId, o.orderId, o.token)).toMatchObject({ status: "new" });
  expect(await getOrder(shopId, o.orderId)).toMatchObject({ alertFailed: true });

  const other = await seedShop("other");
  await retryNotification({ shopId: other.shopId, userId: other.staffId, name: "" }, o.orderId);
  expect(await rows()).toMatchObject([{ status: "failed" }]);
  await retryNotification({ shopId, userId: staffId, name: "" }, o.orderId);
  expect(await sendDue(async () => {})).toEqual({ sent: 1, failed: 0 });
  expect(await getOrder(shopId, o.orderId)).toMatchObject({ alertFailed: false });
});

test("sendDue สองตัวพร้อมกันส่งเมลเดียว", async () => {
  await place();
  const send = vi.fn(() => new Promise<void>((r) => setTimeout(r, 50)));
  await Promise.all([sendDue(send), sendDue(send)]);
  expect(send).toHaveBeenCalledTimes(1);
});

test("last_error ไม่มีรหัสผ่าน SMTP", async () => {
  await place();
  await sendDue(down);
  const [row] = await rows();
  expect(row!.lastError).toBe("EAUTH 535");
});

test("แจ้งเตือนที่ค้างเกิน 24 ชั่วโมงไม่ถูกส่งย้อนหลัง", async () => {
  await place();
  const send = vi.fn(async () => {});
  await sendDue(send, inMinutes(24 * 60 + 5));
  expect(send).not.toHaveBeenCalled();
  expect(await rows()).toMatchObject([{ status: "failed", lastError: "EXPIRED" }]);
});

test("mailerFromEnv เป็น null เมื่อขาดค่าใดค่าหนึ่ง", () => {
  const full = { SMTP_USER: "u@example.test", SMTP_APP_PASSWORD: "x", NOTIFY_TO: "t@example.test" };
  try {
    expect(mailerFromEnv()).toBeNull();
    Object.assign(process.env, full);
    expect(mailerFromEnv()).toBeTypeOf("function");
    for (const key of Object.keys(full)) {
      Object.assign(process.env, full, { [key]: "" });
      expect(mailerFromEnv(), key).toBeNull();
    }
  } finally {
    for (const key of Object.keys(full)) delete process.env[key];
  }
});

test("เซิร์ฟเวอร์เมลค้าง: ลูกค้ายังสั่งได้", async () => {
  for (let i = 0; i < 12; i++) await place();
  let release = () => {};
  const hang = new Promise<void>((r) => (release = r));
  const senders = Array.from({ length: 12 }, () => sendDue(() => hang));
  await new Promise((r) => setTimeout(r, 200));
  const ordered = await Promise.race([place().then(() => "ordered"), new Promise((r) => setTimeout(() => r("stuck"), 2000))]);
  release();
  await Promise.all(senders);
  expect(ordered).toBe("ordered");
});

test("โปรเซสตายระหว่างส่ง: แจ้งเตือนถูกหยิบมาส่งใหม่ภายหลัง", async () => {
  await place();
  void sendDue(() => new Promise(() => {}));
  await vi.waitFor(async () => expect(await rows()).toMatchObject([{ attempts: 1, status: "pending" }]));
  const send = vi.fn(async () => {});
  await sendDue(send);
  expect(send).not.toHaveBeenCalled();
  await sendDue(send, inMinutes(6));
  expect(send).toHaveBeenCalledTimes(1);
  expect(await rows()).toMatchObject([{ status: "sent" }]);
});
