import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { z, type ZodType } from "zod";
import { getStaff, type Staff } from "@/auth/session";
import { getShop } from "@/services/shop";
import { appUrl } from "./app-url";
import { UserError } from "./errors";
import { clientIp, getSessionToken } from "./request";

z.config(z.locales.th());

export type ActionResult<T> = { ok: true; data: T } | { ok: false; message: string; code?: string; ref?: string };
type Action<O> = (input: unknown) => Promise<ActionResult<O>>;

async function guarded<I, O>(schema: ZodType<I>, input: unknown, work: (input: I) => Promise<O>): Promise<ActionResult<O>> {
  try {
    // Browsers always send Origin on these requests, so a missing one is refused too.
    if ((await headers()).get("origin") !== appUrl().origin) {
      return { ok: false, code: "BAD_ORIGIN", message: "คำขอนี้ไม่ได้มาจากหน้าเว็บของร้าน กรุณาเปิดหน้าใหม่แล้วลองอีกครั้ง" };
    }
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { ok: false, code: "INVALID", message: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
    return { ok: true, data: await work(parsed.data) };
  } catch (error) {
    unstable_rethrow(error); // redirects are control flow, not failures
    if (error instanceof UserError) return { ok: false, code: error.code, message: error.message };
    const ref = randomUUID().slice(0, 8);
    console.error(`[${ref}]`, error);
    return { ok: false, message: `ระบบขัดข้อง กรุณาลองใหม่ หรือแจ้งรหัส ${ref} ให้ร้าน`, ref };
  }
}

/** For customers, who never sign in. */
export function publicAction<I, O>(schema: ZodType<I>, fn: (c: { shopId: string; ip: string | null }, input: I) => Promise<O>): Action<O> {
  return async (input) => guarded(schema, input, async (data) => fn({ shopId: (await getShop()).id, ip: await clientIp() }, data));
}

/** The account and its shop are read again on every call. */
export function staffAction<I, O>(schema: ZodType<I>, fn: (staff: Staff, input: I) => Promise<O>): Action<O> {
  return async (input) =>
    guarded(schema, input, async (data) => {
      const token = await getSessionToken();
      const staff = token ? await getStaff(token) : null;
      if (!staff) throw new UserError("SIGNED_OUT", "หมดเวลาใช้งาน กรุณาเข้าสู่ระบบใหม่");
      return fn(staff, data);
    });
}
