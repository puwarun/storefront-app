import { and, asc, eq, lte } from "drizzle-orm";
import type { Staff } from "@/auth/session";
import { withTx, type Tx } from "@/db/client";
import { notifications, orders } from "@/db/schema";
import { formatBaht } from "@/domain/money";
import { appUrl } from "@/lib/app-url";
import { mailerFromEnv, type Mail, type Send } from "@/lib/mailer";
import { loadItems, sumItems } from "./orders";

const MINUTE = 60_000;
const RETRY_AFTER = [1, 5, 30, 120];
const MAX_ATTEMPTS = RETRY_AFTER.length + 1;
/** Longer than the mailer's own time limits. */
const LEASE = 5 * MINUTE;
const TOO_OLD = 24 * 60 * MINUTE;
const BATCH = 50;

type Job = typeof notifications.$inferSelect;

async function compose(tx: Tx, job: Job): Promise<Mail> {
  const [order] = await tx.select().from(orders).where(and(eq(orders.shopId, job.shopId), eq(orders.id, job.orderId)));
  const { number, shippingSatang } = order!;
  const total = formatBaht(sumItems(await loadItems(tx, job.shopId, job.orderId)) + shippingSatang);
  const subject = { new: `ออเดอร์ใหม่ ${number} ${total}`, edited: `ลูกค้าแก้ออเดอร์ ${number}`, cancelled: `ลูกค้ายกเลิกออเดอร์ ${number}` }[job.kind];
  // No customer details: this mail leaves our system, and the link needs a login.
  return { subject, text: `${subject}\n\nเลขออเดอร์: ${number}\nยอดเงิน: ${total}\n\nเปิดดูในหลังร้าน: ${new URL(`/admin/orders/${job.orderId}`, appUrl())}\n` };
}

/** Codes only. A mail server's own words can repeat what was sent to it. */
function reason(error: unknown): string {
  const e = error as { code?: unknown; responseCode?: unknown } | null;
  return [e?.code, e?.responseCode].filter((x) => typeof x === "string" || typeof x === "number").join(" ") || "UNKNOWN";
}

/**
 * Takes one alert by moving its next attempt into the future, in a transaction of its own. The mail
 * server is only contacted afterwards: a slow one must never hold database connections that customers
 * need. If this process dies while sending, the alert becomes due again when the lease runs out.
 */
async function claim(now: Date): Promise<{ id: string; attempts: number; mail: Mail } | "expired" | null> {
  return withTx(async (tx) => {
    const [job] = await tx.select().from(notifications)
      .where(and(eq(notifications.status, "pending"), lte(notifications.nextAttemptAt, now)))
      .orderBy(asc(notifications.nextAttemptAt)).limit(1).for("update", { skipLocked: true });
    if (!job) return null;
    const update = (set: Partial<Job>) => tx.update(notifications).set(set).where(eq(notifications.id, job.id));
    // Email may be switched on long after these orders were handled.
    const expired = now.getTime() - job.nextAttemptAt.getTime() > TOO_OLD;
    if (expired || job.attempts >= MAX_ATTEMPTS) {
      await update({ status: "failed", lastError: expired ? "EXPIRED" : "INTERRUPTED" });
      return "expired";
    }
    const attempts = job.attempts + 1;
    await update({ attempts, nextAttemptAt: new Date(now.getTime() + LEASE) });
    return { id: job.id, attempts, mail: await compose(tx, job) };
  });
}

/** Matching on `attempts` ignores a late answer when someone else has taken the alert since. */
const finish = (job: { id: string; attempts: number }, set: Partial<Job>) =>
  withTx((tx) => tx.update(notifications).set(set).where(and(eq(notifications.id, job.id), eq(notifications.attempts, job.attempts))));

async function sendNext(send: Send, now: Date): Promise<"sent" | "failed" | "expired" | "none"> {
  const job = await claim(now);
  if (!job) return "none";
  if (job === "expired") return "expired";
  try {
    await send(job.mail);
  } catch (error) {
    const wait = RETRY_AFTER[job.attempts - 1];
    await finish(job, { lastError: reason(error), ...(wait === undefined ? { status: "failed" } : { nextAttemptAt: new Date(now.getTime() + wait * MINUTE) }) });
    return "failed";
  }
  await finish(job, { status: "sent", lastError: null });
  return "sent";
}

export async function sendDue(send: Send, now = new Date()): Promise<{ sent: number; failed: number }> {
  const result = { sent: 0, failed: 0 };
  for (let i = 0; i < BATCH; i++) {
    const outcome = await sendNext(send, now);
    if (outcome === "none") break;
    if (outcome !== "expired") result[outcome]++;
  }
  return result;
}

let running = false;
let again = false;

/** Safe to call from anywhere: does nothing without email settings, never throws, and runs one at a time. */
export async function sendAlerts(): Promise<void> {
  const send = mailerFromEnv();
  if (!send) return;
  again = true;
  if (running) return;
  running = true;
  try {
    while (again) {
      again = false;
      const { failed } = await sendDue(send);
      if (failed > 0) console.error(`email alerts: ${failed} failed, will retry`);
    }
  } catch (error) {
    console.error("email alerts:", error);
  } finally {
    running = false;
  }
}

export async function retryNotification(staff: Staff, orderId: string): Promise<void> {
  await withTx((tx) =>
    tx.update(notifications).set({ status: "pending", attempts: 0, nextAttemptAt: new Date() })
      .where(and(eq(notifications.shopId, staff.shopId), eq(notifications.orderId, orderId), eq(notifications.status, "failed"))),
  );
}
