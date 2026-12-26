import { beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { createStaff, login } from "@/auth/staff";
import { withTx } from "@/db/client";
import { orders } from "@/db/schema";
import { publicAction, staffAction } from "@/lib/action";
import { appUrl } from "@/lib/app-url";
import { clientIp, setSessionCookie } from "@/lib/request";
import { resetDb, seedShop } from "./helpers";

const request = vi.hoisted(() => ({ origin: null as string | null, sid: null as string | null, forwarded: "", cookie: null as null | Record<string, unknown> }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ ...(request.origin && { origin: request.origin }), "x-forwarded-for": request.forwarded }),
  cookies: async () => ({
    get: () => (request.sid ? { value: request.sid } : undefined),
    set: (_n: string, _v: string, o: Record<string, unknown>) => (request.cookie = o),
  }),
}));

const schema = z.object({ n: z.number() });
let shopId: string;

beforeEach(async () => {
  await resetDb();
  ({ shopId } = await seedShop());
  process.env.APP_URL = "http://127.0.0.1:3400";
  delete process.env.TRUST_PROXY;
  Object.assign(request, { origin: "http://127.0.0.1:3400", sid: null, forwarded: "" });
});

test("Origin ผิดถูกปฏิเสธก่อนทำงานใดๆ", async () => {
  const work = vi.fn(async (c: { shopId: string }) => c.shopId);
  const action = publicAction(schema, work);
  for (const origin of ["https://evil.example", "null", null, "http://127.0.0.1:3400.evil.example"]) {
    request.origin = origin;
    expect(await action({ n: 1 })).toMatchObject({ ok: false });
  }
  expect(work).not.toHaveBeenCalled();
  request.origin = "http://127.0.0.1:3400";
  expect(await action({ n: 1 })).toEqual({ ok: true, data: shopId });
  expect(await action({ n: "x" })).toMatchObject({ ok: false });
});

test("error ภายในคืนแค่ ref และ log ไม่มีข้อมูลลูกค้า", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const secret = "คุณลูกค้าความลับ";
  const row = { shopId, number: "N", idempotencyKey: "k", payloadHash: "h", recipientName: secret, phone: "0812345678", address: secret };
  const result = await publicAction(schema, () => withTx((tx) => tx.insert(orders).values([row, row])))({ n: 1 });
  expect(result).toMatchObject({ ok: false, ref: expect.any(String) });
  expect(JSON.stringify(result)).not.toMatch(/orders|insert/i);
  const logged = log.mock.calls.flat().map((x) => (x instanceof Error ? `${x.message} ${x.stack} ${JSON.stringify(x)} ${String(x.cause)}` : String(x))).join();
  expect(logged).toContain("23505");
  expect(logged).not.toContain(secret);
  expect(logged).not.toContain("0812345678");
  log.mockRestore();
});

test("staffAction ปฏิเสธเมื่อไม่ login และได้ร้านจาก server", async () => {
  const work = vi.fn(async (staff: { shopId: string }) => staff.shopId);
  expect(await staffAction(schema, work)({ n: 1 })).toMatchObject({ ok: false, code: "SIGNED_OUT" });
  expect(work).not.toHaveBeenCalled();
  await createStaff({ shopSlug: "shop", email: "a@example.test", name: "a", password: "a long enough one" });
  request.sid = (await login({ email: "a@example.test", password: "a long enough one", ip: null })).token;
  expect(await staffAction(schema, work)({ n: 1 })).toEqual({ ok: true, data: shopId });
});

test("cookie เป็น HttpOnly Lax และ Secure เมื่อเป็น https", async () => {
  await setSessionCookie("t");
  expect(request.cookie).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", secure: false });
  Object.assign(process.env, { APP_URL: "https://shop.example", TRUST_PROXY: "1" });
  await setSessionCookie("t");
  expect(request.cookie).toMatchObject({ secure: true });
});

test("เชื่อ x-forwarded-for เฉพาะเมื่อมี proxy และใช้ค่าท้ายสุด", async () => {
  request.forwarded = "1.1.1.1, 203.0.113.5";
  expect(await clientIp()).toBeNull();
  process.env.TRUST_PROXY = "1";
  expect(await clientIp()).toBe("203.0.113.5");
});

test("https โดยไม่ตัดสินใจเรื่อง proxy เปิดเซิร์ฟเวอร์ไม่ได้", () => {
  process.env.APP_URL = "https://shop.example";
  expect(() => appUrl()).toThrow(/TRUST_PROXY/);
  process.env.APP_URL = "http://shop.example";
  expect(() => appUrl()).toThrow(/https/);
});
