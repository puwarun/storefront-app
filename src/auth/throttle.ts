import { and, desc, eq, gt, lt, sql } from "drizzle-orm";
import { withTx, type Tx } from "@/db/client";
import { loginAttempts } from "@/db/schema";
import { UserError } from "@/lib/errors";

const MINUTES = 60_000;
const WINDOW = 15 * MINUTES;
const LOCKOUT = 15 * MINUTES;
const LIMITS = { email: 5, ip: 20 };

/** Locked when the newest `limit` failures fit in one window and the last was within the lockout. */
function isLocked(failures: Date[], limit: number, now: Date): boolean {
  const newest = failures[0];
  const oldest = failures[limit - 1];
  if (!newest || !oldest) return false;
  return newest.getTime() - oldest.getTime() <= WINDOW && now.getTime() - newest.getTime() < LOCKOUT;
}

async function recentFailures(tx: Tx, key: "email" | "ip", value: string, now: Date): Promise<Date[]> {
  const recent = and(eq(loginAttempts[key], value), gt(loginAttempts.at, new Date(now.getTime() - WINDOW - LOCKOUT)));
  const rows = await tx
    .select({ succeeded: loginAttempts.succeeded, at: loginAttempts.at })
    .from(loginAttempts)
    // Successes clear an account's count but never an address's: otherwise an attacker
    // could reset it by logging in to their own account.
    .where(key === "ip" ? and(recent, eq(loginAttempts.succeeded, false)) : recent)
    .orderBy(desc(loginAttempts.at))
    .limit(LIMITS[key]);
  const lastSuccess = rows.findIndex((r) => r.succeeded);
  return (lastSuccess === -1 ? rows : rows.slice(0, lastSuccess)).map((r) => r.at);
}

/**
 * Books a failed attempt BEFORE the password is checked, under a lock, so parallel guesses
 * cannot all slip in under the limit. Call `markSucceeded` when the password turns out right.
 */
export async function reserveAttempt(email: string, ip: string | null, now: Date): Promise<string> {
  return withTx(async (tx) => {
    // Fixed order (email, then ip) so two requests cannot deadlock.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"email:" + email}, 0))`);
    if (ip) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"ip:" + ip}, 0))`);
    const locked =
      isLocked(await recentFailures(tx, "email", email, now), LIMITS.email, now) ||
      (ip !== null && isLocked(await recentFailures(tx, "ip", ip, now), LIMITS.ip, now));
    if (locked) throw new UserError("THROTTLED", "ใส่รหัสผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่");
    const [row] = await tx.insert(loginAttempts).values({ email, ip, succeeded: false, at: now }).returning({ id: loginAttempts.id });
    return row!.id;
  });
}

export async function markSucceeded(tx: Tx, attemptId: string, now: Date): Promise<void> {
  await tx.update(loginAttempts).set({ succeeded: true }).where(eq(loginAttempts.id, attemptId));
  await tx.delete(loginAttempts).where(lt(loginAttempts.at, new Date(now.getTime() - 24 * 60 * MINUTES)));
}
