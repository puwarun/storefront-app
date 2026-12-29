// Keeps this shop and stock-app in step. Design: docs/superpowers/specs/2026-12-29-stock-link-design.md
import { and, asc, eq, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import type { Staff } from "@/auth/session";
import { withTx, type Tx } from "@/db/client";
import { orderItems, orders, variants } from "@/db/schema";
import { overLimits } from "@/domain/stock-limits";
import { UserError } from "@/lib/errors";
import { stockFromEnv, type Stock, type StockLevel } from "@/lib/stock-client";

const MINUTE = 60_000;
/** Longer than any request to stock-app can take. */
const GIVE_UP_AFTER = 2 * MINUTE;
const CHUNK = 500;

/** Refusals that waiting will not change: the goods were counted since, or partly returned by hand. */
const NEEDS_PERSON = new Set(["BEFORE_COUNT", "HAS_RETURNS"]);

export type StockLink = { stockSku: string | null; stockUnit: string | null };
export type StockLine = { sku: string; unit: string; qty: number };

export function requireStock(): Stock {
  const stock = stockFromEnv();
  if (!stock) throw new UserError("STOCK_OFF", "ออเดอร์นี้มีสินค้าที่จับคู่กับสต๊อก แต่ยังไม่ได้ตั้งค่าเชื่อม stock-app ดูวิธีใน README");
  return stock;
}

/** What an order takes from stock-app, by today's links. Products without a link are the staff's own business. */
export async function linkedLines(tx: Tx, shopId: string, orderId: string): Promise<StockLine[]> {
  const rows = await tx
    .select({ sku: variants.stockSku, unit: variants.stockUnit, qty: orderItems.quantity })
    .from(orderItems)
    .innerJoin(variants, and(eq(variants.shopId, orderItems.shopId), eq(variants.id, orderItems.variantId)))
    .where(and(eq(orderItems.shopId, shopId), eq(orderItems.orderId, orderId), isNotNull(variants.stockSku)))
    .orderBy(asc(orderItems.position));
  return rows.map((r) => ({ sku: r.sku!, unit: r.unit!, qty: r.qty }));
}

/** A customer waits for this answer, so not for long. */
const ASK_FOR = 3_000;

/**
 * The lines that ask for more than stock-app has, with the most that can be ordered. Call it outside any transaction.
 * Nothing is reserved, so accepting the order checks again. Without an answer customers may order, as if nothing were linked.
 */
export async function stockLimits(shopId: string, lines: { variantId: string; quantity: number }[]): Promise<Map<string, number>> {
  const stock = stockFromEnv();
  if (!stock || lines.length === 0) return new Map();
  const linked = await withTx((tx) =>
    tx.select({ id: variants.id, sku: variants.stockSku, unit: variants.stockUnit }).from(variants)
      .where(and(eq(variants.shopId, shopId), inArray(variants.id, lines.map((l) => l.variantId)), isNotNull(variants.stockSku), isNull(variants.retiredAt))),
  );
  if (linked.length === 0) return new Map();
  let levels: StockLevel[];
  try {
    levels = await stock.levels(linked.map((v) => ({ sku: v.sku!, unit: v.unit! })), ASK_FOR);
  } catch (error) {
    if (error instanceof UserError) return new Map();
    throw error;
  }
  const quantity = new Map(lines.map((l) => [l.variantId, l.quantity]));
  return overLimits(linked.flatMap((v, n) => {
    const { left, size } = levels[n] ?? {};
    return left === undefined || !size ? [] : [{ variantId: v.id, quantity: quantity.get(v.id)!, item: v.sku!.toLowerCase(), size, left }];
  }));
}

/** Saved before stock-app is asked: if the answer is lost, returnDue follows up. */
export const taking = (order: { stockSeq: number }) => ({ stockState: "taking" as const, stockSeq: order.stockSeq + 1, stockError: null, stockTryAt: new Date(Date.now() + GIVE_UP_AFTER) });

/** For any cancellation. Does nothing to an order that never touched stock-app. */
export const givingBack = (order: { stockState: string | null }) =>
  order.stockState === "taking" || order.stockState === "taken" ? { stockState: "returning" as const, stockTryAt: new Date() } : {};

/** Takes one order that must give stock back. Marking it "returning" keeps a new confirmation away until that is settled. */
async function claim(now: Date) {
  return withTx(async (tx) => {
    const [order] = await tx.select().from(orders)
      .where(and(inArray(orders.stockState, ["taking", "returning"]), lte(orders.stockTryAt, now)))
      .orderBy(asc(orders.stockTryAt)).limit(1).for("update", { skipLocked: true });
    if (!order) return null;
    await tx.update(orders).set({ stockState: "returning", stockSeq: order.stockSeq + 1, stockTryAt: new Date(now.getTime() + MINUTE) }).where(eq(orders.id, order.id));
    return { ...order, stockSeq: order.stockSeq + 1 };
  });
}

export async function returnDue(now = new Date()): Promise<void> {
  const stock = stockFromEnv();
  if (!stock) return;
  for (;;) {
    const order = await claim(now);
    if (!order) return;
    const isNew = order.status === "new";
    const settle = (set: Partial<typeof orders.$inferInsert>) => withTx((tx) => tx.update(orders).set(set).where(and(eq(orders.id, order.id), eq(orders.stockState, "returning"))));
    try {
      await stock.giveBack({ ref: order.id, seq: order.stockSeq, reason: order.status === "cancelled" ? `ยกเลิกออเดอร์ ${order.number}` : `ออเดอร์ ${order.number} รับเรื่องไม่สำเร็จ`, final: !isNew });
    } catch (error) {
      if (!(error instanceof UserError)) throw error;
      await settle({ stockError: error.message, ...(NEEDS_PERSON.has(error.code) && { stockState: "stuck", stockTryAt: null }) });
      if (error.code === "STOCK_DOWN") return; // the rest would only wait for the same silence
      continue;
    }
    // Cancelled while we were asking: then this return was not final, so ask once more.
    await withTx(async (tx) => {
      const [current] = await tx.select().from(orders).where(eq(orders.id, order.id)).for("update");
      if (current!.stockState !== "returning") return;
      const again = isNew && current!.status !== "new";
      await tx.update(orders).set(again ? { stockTryAt: now } : { stockState: isNew ? null : "returned", stockError: null, stockTryAt: null }).where(eq(orders.id, order.id));
    });
  }
}

/** After someone has looked in stock-app: try the return again, or record that they settled it there themselves. */
export async function resolveStuck(staff: Staff, i: { id: string; how: "retry" | "settled" }): Promise<void> {
  const set = i.how === "retry" ? { stockState: "returning" as const, stockTryAt: new Date() } : { stockState: "returned" as const, stockError: null, stockTryAt: null };
  // An open order is never "settled": accepting it would then find the old issue still in force.
  const allowed = and(eq(orders.shopId, staff.shopId), eq(orders.id, i.id), eq(orders.stockState, "stuck"), i.how === "settled" ? eq(orders.status, "cancelled") : undefined);
  const rows = await withTx((tx) => tx.update(orders).set(set).where(allowed).returning({ id: orders.id }));
  if (rows.length === 0) throw new UserError("STALE", "ออเดอร์นี้เพิ่งถูกจัดการจากอีกหน้าจอ รีเฟรชแล้วตรวจอีกครั้ง");
}

/** In stock means one whole unit can be sold now. Without an answer, what we knew last stays. */
async function refreshLevels(stock: Stock): Promise<void> {
  const linked = await withTx((tx) => tx.select().from(variants).where(and(isNotNull(variants.stockSku), isNull(variants.retiredAt))));
  for (let at = 0; at < linked.length; at += CHUNK) {
    const part = linked.slice(at, at + CHUNK);
    const levels = await stock.levels(part.map((v) => ({ sku: v.stockSku!, unit: v.stockUnit! })));
    const changed = part.flatMap((v, n) => {
      const next = { inStock: (levels[n]?.available ?? 0) >= 1, stockError: levels[n]?.error ?? null };
      return next.inStock === v.inStock && next.stockError === v.stockError ? [] : [{ v, next }];
    });
    await withTx(async (tx) => {
      // Only if still linked to the same thing: someone may have edited the product meanwhile.
      for (const { v, next } of changed) await tx.update(variants).set(next).where(and(eq(variants.id, v.id), eq(variants.stockSku, v.stockSku!), eq(variants.stockUnit, v.stockUnit!)));
    });
  }
}

let running = false;
let again = false;

/** Safe to call from anywhere: does nothing without a link, never throws, and runs one at a time. */
export async function syncStock(): Promise<void> {
  again = true;
  if (running) return;
  running = true;
  try {
    while (again) {
      again = false;
      const stock = stockFromEnv();
      if (!stock) return;
      await returnDue();
      await refreshLevels(stock);
    }
  } catch (error) {
    console.error("stock link:", error instanceof UserError ? error.code : error);
  } finally {
    running = false;
  }
}

/** Refuses a link stock-app does not know. Links already saved are not asked about: trouble with them must not block a price change. When it cannot be asked, the next sync reports the problem on the product. */
export async function checkStockLinks(list: StockLink[], before: StockLink[] = []): Promise<void> {
  if (list.some((v) => !v.stockSku !== !v.stockUnit)) throw new UserError("HALF_LINK", "การจับคู่สต๊อกต้องใส่ทั้ง SKU และหน่วย หรือเว้นว่างทั้งคู่");
  const items = list.flatMap((v) => (v.stockSku && !before.some((b) => b.stockSku === v.stockSku && b.stockUnit === v.stockUnit) ? [{ sku: v.stockSku, unit: v.stockUnit! }] : []));
  const stock = stockFromEnv();
  if (items.length === 0 || !stock) return;
  let levels: StockLevel[];
  try {
    levels = await stock.levels(items);
  } catch (error) {
    if (error instanceof UserError && error.code === "STOCK_DOWN") return;
    throw error;
  }
  const wrong = levels.flatMap((l) => l.error ?? []);
  if (wrong.length > 0) throw new UserError("UNKNOWN_LINK", wrong.join(" · "));
}
