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

/** Handles one alert while its row is locked, so two senders never take the same one. */
async function sendNext(send: Send, now: Date): Promise<"sent" | "failed" | "expired" | "none"> {
  return withTx(async (tx) => {
    const [job] = await tx.select().from(notifications)
      .where(and(eq(notifications.status, "pending"), lte(notifications.nextAttemptAt, now)))
      .orderBy(asc(notifications.nextAttemptAt)).limit(1).for("update", { skipLocked: true });
    if (!job) return "none";
    const update = (set: Partial<Job>) => tx.update(notifications).set(set).where(eq(notifications.id, job.id));
    // Email may be switched on long after these orders were handled.
    if (now.getTime() - job.nextAttemptAt.getTime() > TOO_OLD) {
      await update({ status: "failed", lastError: "EXPIRED" });
      return "expired";
    }
    const mail = await compose(tx, job);
    const attempts = job.attempts + 1;
    try {
      await send(mail);
    } catch (error) {
      const wait = RETRY_AFTER[attempts - 1];
      await update({
        attempts,
        lastError: reason(error),
        ...(wait === undefined ? { status: "failed" } : { nextAttemptAt: new Date(now.getTime() + wait * MINUTE) }),
      });
      return "failed";
    }
    await update({ attempts, status: "sent", lastError: null });
    return "sent";
  });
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

/** Safe to call from anywhere: does nothing without email settings and never throws. */
export async function sendAlerts(): Promise<void> {
  const send = mailerFromEnv();
  if (!send) return;
  try {
    const { failed } = await sendDue(send);
    if (failed > 0) console.error(`email alerts: ${failed} failed, will retry`);
  } catch (error) {
    console.error("email alerts:", error);
  }
}

export async function retryNotification(staff: Staff, orderId: string): Promise<void> {
  await withTx((tx) =>
    tx.update(notifications).set({ status: "pending", attempts: 0, nextAttemptAt: new Date() })
      .where(and(eq(notifications.shopId, staff.shopId), eq(notifications.orderId, orderId), eq(notifications.status, "failed"))),
  );
}
