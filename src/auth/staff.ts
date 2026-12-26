import { and, eq, isNull } from "drizzle-orm";
import { withTx, type Tx } from "@/db/client";
import { loginAttempts, sessions, shops, users } from "@/db/schema";
import { DbError, UserError } from "@/lib/errors";
import { hashPassword, verifyDecoy, verifyPassword } from "./password";
import { createSession } from "./session";
import { markSucceeded, reserveAttempt } from "./throttle";

export { getStaff, logout, type Staff } from "./session";

const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Throttled, and equally slow and equally vague for unknown emails. */
export async function login(i: { email: string; password: string; ip: string | null; now?: Date }): Promise<{ token: string }> {
  const now = i.now ?? new Date();
  const email = normalizeEmail(i.email);
  const attemptId = await reserveAttempt(email, i.ip, now);
  const invalid = () => new UserError("INVALID_CREDENTIALS", "อีเมลหรือรหัสผ่านไม่ถูกต้อง");
  const [user] = await withTx((tx) => tx.select().from(users).where(eq(users.email, email)));
  const matches = user ? await verifyPassword(user.passwordHash, i.password) : await verifyDecoy(i.password);
  if (!matches || !user) throw invalid();
  return withTx(async (tx) => {
    // The password may have been reset or the account disabled while we were checking it.
    const [still] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, user.id), eq(users.passwordHash, user.passwordHash), isNull(users.disabledAt)))
      .for("no key update");
    if (!still) throw invalid();
    await markSucceeded(tx, attemptId, now);
    return { token: await createSession(tx, user.id, now) };
  });
}

export async function createStaff(i: { shopSlug: string; email: string; name: string; password: string }): Promise<string> {
  const passwordHash = await hashPassword(i.password);
  try {
    return await withTx(async (tx) => {
      const [shop] = await tx.select({ id: shops.id }).from(shops).where(eq(shops.slug, i.shopSlug));
      if (!shop) throw new UserError("NOT_FOUND", `ไม่พบร้าน ${i.shopSlug}`);
      const [user] = await tx
        .insert(users)
        .values({ shopId: shop.id, email: normalizeEmail(i.email), name: i.name, passwordHash })
        .returning({ id: users.id });
      return user!.id;
    });
  } catch (error) {
    if (error instanceof DbError && error.constraint === "users_email_unique") throw new UserError("EMAIL_TAKEN", "อีเมลนี้มีบัญชีอยู่แล้ว");
    throw error;
  }
}

async function changeStaff(email: string, change: Partial<typeof users.$inferInsert>, also?: (tx: Tx, email: string) => Promise<unknown>) {
  await withTx(async (tx) => {
    const [user] = await tx.update(users).set(change).where(eq(users.email, normalizeEmail(email))).returning({ id: users.id });
    if (!user) throw new UserError("NOT_FOUND", "ไม่พบบัญชีนี้");
    await tx.delete(sessions).where(eq(sessions.userId, user.id));
    await also?.(tx, normalizeEmail(email));
  });
}

/** Signs the account out everywhere, reopens it if it was disabled, and lifts any lockout. */
export async function setStaffPassword(email: string, password: string): Promise<void> {
  await changeStaff(email, { passwordHash: await hashPassword(password), disabledAt: null }, (tx, address) =>
    tx.delete(loginAttempts).where(eq(loginAttempts.email, address)),
  );
}

export async function disableStaff(email: string): Promise<void> {
  await changeStaff(email, { disabledAt: new Date() });
}
