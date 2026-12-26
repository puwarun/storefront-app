import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { withTx, type Tx } from "@/db/client";
import { sessions, users } from "@/db/schema";

const HOUR = 3_600_000;
const IDLE_LIMIT = 12 * HOUR;
export const MAX_AGE = 7 * 24 * HOUR;

export type Staff = { userId: string; shopId: string; name: string };

/** Only the hash is stored, so a copy of the database cannot be used to sign in. */
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(tx: Tx, userId: string, now: Date): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await tx.insert(sessions).values({ tokenHash: hashToken(token), userId, lastSeenAt: now, expiresAt: new Date(now.getTime() + MAX_AGE) });
  return token;
}

export async function getStaff(token: string, now = new Date()): Promise<Staff | null> {
  const tokenHash = hashToken(token);
  return withTx(async (tx) => {
    const [row] = await tx
      .select({ session: sessions, userId: users.id, shopId: users.shopId, name: users.name, disabledAt: users.disabledAt })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(eq(sessions.tokenHash, tokenHash));
    if (!row || row.disabledAt) return null;
    const idle = now.getTime() - row.session.lastSeenAt.getTime();
    if (idle > IDLE_LIMIT || now > row.session.expiresAt) {
      await tx.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
      return null;
    }
    // Once a minute is precise enough, and avoids a write on every request.
    if (idle > 60_000) await tx.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.tokenHash, tokenHash));
    return { userId: row.userId, shopId: row.shopId, name: row.name };
  });
}

export async function logout(token: string): Promise<void> {
  await withTx((tx) => tx.delete(sessions).where(eq(sessions.tokenHash, hashToken(token))));
}
