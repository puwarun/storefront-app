import { beforeEach, expect, test } from "vitest";
import { withTx } from "@/db/client";
import { sessions, users } from "@/db/schema";
import { createStaff, disableStaff, getStaff, login, logout, setStaffPassword } from "@/auth/staff";
import { resetDb, seedShop } from "./helpers";

const email = "may@example.test";
const password = "a long enough one";
const t0 = new Date("2026-12-26T03:00:00Z");
const after = (minutes: number) => new Date(t0.getTime() + minutes * 60_000);
const attempt = (p: string, now = t0, ip: string | null = null, e = email) => login({ email: e, password: p, ip, now });

beforeEach(async () => {
  await resetDb();
  await seedShop();
  await createStaff({ shopSlug: "shop", email: " May@Example.test ", name: "เมย์", password });
});

test("อีเมลไม่มีจริงกับรหัสผิดได้ error เดียวกัน", async () => {
  const wrong = await attempt("wrong password!").catch((e) => e);
  const unknown = await attempt(password, t0, null, "nobody@example.test").catch((e) => e);
  expect(wrong).toMatchObject({ code: "INVALID_CREDENTIALS" });
  expect({ code: unknown.code, message: unknown.message }).toEqual({ code: wrong.code, message: wrong.message });
});

test("ผิด 5 ครั้งแล้วรหัสถูกก็ยังถูกพัก และผ่านเมื่อพ้น 15 นาที", async () => {
  // Parallel, so guesses cannot slip in under the limit together.
  const results = await Promise.allSettled(Array.from({ length: 8 }, () => attempt("wrong password!")));
  const codes = results.map((r) => (r as PromiseRejectedResult).reason.code);
  expect(codes.filter((c) => c === "INVALID_CREDENTIALS")).toHaveLength(5);
  await expect(attempt(password, after(14))).rejects.toMatchObject({ code: "THROTTLED" });
  await expect(attempt(password, after(16))).resolves.toHaveProperty("token");
});

test("ผิด 20 ครั้งจาก IP เดียวถูกพักแม้คนละบัญชี", async () => {
  for (let i = 0; i < 20; i++) await attempt("wrong password!", t0, "203.0.113.9", `x${i}@example.test`).catch(() => {});
  await expect(attempt(password, t0, "203.0.113.9")).rejects.toMatchObject({ code: "THROTTLED" });
  await expect(attempt(password, t0, "203.0.113.10")).resolves.toHaveProperty("token");
});

test("session หมดเมื่อ idle เกิน 12 ชม. และเมื่อครบ 7 วันแม้ใช้งานตลอด", async () => {
  const idle = await attempt(password);
  expect(await getStaff(idle.token, after(11 * 60))).toMatchObject({ name: "เมย์" });
  expect(await getStaff(idle.token, after(24 * 60))).toBeNull();

  const busy = await attempt(password);
  for (let h = 10; h < 168; h += 10) expect(await getStaff(busy.token, after(h * 60))).not.toBeNull();
  expect(await getStaff(busy.token, after(168 * 60 + 1))).toBeNull();
});

test("ปิดบัญชีหรือตั้งรหัสใหม่แล้ว token เดิมได้ null", async () => {
  const first = await attempt(password);
  await setStaffPassword(email, "another long password");
  expect(await getStaff(first.token, t0)).toBeNull();
  const second = await attempt("another long password");
  await disableStaff(email);
  expect(await getStaff(second.token, t0)).toBeNull();
  await expect(attempt("another long password")).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
  await expect(disableStaff("nobody@example.test")).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("ออกจากระบบแล้ว token ใช้ไม่ได้", async () => {
  const { token } = await attempt(password);
  await logout(token);
  expect(await getStaff(token, t0)).toBeNull();
});

test("รหัส 11 ตัวถูกปฏิเสธ และ DB ไม่มี token ตัวจริง", async () => {
  await expect(createStaff({ shopSlug: "shop", email: "b@example.test", name: "b", password: "12345678901" })).rejects.toMatchObject({ code: "WEAK_PASSWORD" });
  const { token } = await attempt(password);
  const stored = JSON.stringify(await withTx(async (tx) => [await tx.select().from(sessions), await tx.select().from(users)]));
  expect(stored).not.toContain(token);
  expect(stored).not.toContain(password);
  expect(stored).toContain("$argon2id$v=19$m=19456,t=2,p=1$");
});

test("อีเมลซ้ำบอกเป็นข้อความที่อ่านได้", async () => {
  await expect(createStaff({ shopSlug: "shop", email, name: "b", password })).rejects.toMatchObject({ code: "EMAIL_TAKEN" });
});
