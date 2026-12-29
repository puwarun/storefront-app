import { createHash, randomInt } from "node:crypto";
import { and, asc, count, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import { withTx, type Tx } from "@/db/client";
import { notifications, orderAttempts, orderEvents, orderItems, orders, products, variants } from "@/db/schema";
import { MAX_LINES } from "@/cart/store";
import { normalizePhone } from "@/domain/phone";
import { UserError } from "@/lib/errors";
import { isUuid } from "@/lib/ids";
import { isOrderToken, orderToken } from "@/lib/order-link";
import { coverImage } from "./catalog";
import { givingBack, stockLimits } from "./stock";

export type CartLine = { variantId: string; quantity: number };
export type QuoteLine = {
  variantId: string;
  productName: string;
  variantName: string;
  image: string | null;
  priceSatang: number;
  quantity: number;
  available: boolean;
  /** Set only when the cart asks for more than there is: the most of this line that can be ordered. */
  max: number | null;
};
/** `missing` are variants a customer can no longer see at all. */
export type Quote = { lines: QuoteLine[]; missing: string[]; itemsSatang: number };
export type Recipient = { name: string; phone: string; address: string; note?: string };
/** The prices the customer was looking at when they pressed the button. */
export type Seen = { variantId: string; priceSatang: number }[];
export type SubmitResult = { status: "ok"; orderId: string; number: string; token: string } | { status: "changed"; quote: Quote };
export type OrderItem = { variantId: string; productName: string; variantName: string; sku: string; priceSatang: number; quantity: number };
export type CustomerOrder = {
  id: string;
  number: string;
  status: (typeof orders.$inferSelect)["status"];
  version: number;
  placedAt: Date;
  recipient: Required<Recipient>;
  items: OrderItem[];
  itemsSatang: number;
  shippingSatang: number;
};

const MAX_EDITS = 20;
const HOUR = 3_600_000;

export const sumItems = (items: { priceSatang: number; quantity: number }[]) => items.reduce((sum, i) => sum + i.priceSatang * i.quantity, 0);

function mergeLines(lines: CartLine[]): CartLine[] {
  const merged = new Map<string, number>();
  for (const { variantId, quantity } of lines) {
    if (!isUuid(variantId) || !Number.isInteger(quantity) || quantity < 1) throw new UserError("BAD_CART", "จำนวนสินค้าไม่ถูกต้อง");
    merged.set(variantId, (merged.get(variantId) ?? 0) + quantity);
  }
  if (merged.size > MAX_LINES) throw new UserError("BAD_CART", `สั่งได้ไม่เกิน ${MAX_LINES} รายการต่อออเดอร์`);
  if ([...merged.values()].some((q) => q > 99)) throw new UserError("BAD_CART", "สั่งได้ไม่เกิน 99 ชิ้นต่อรายการ");
  return [...merged].map(([variantId, quantity]) => ({ variantId, quantity }));
}

/** The only place prices are read for an order. The browser's prices are never used. */
async function priceLines(tx: Tx, shopId: string, lines: CartLine[], limits: Map<string, number>, lock: boolean): Promise<Quote & { items: OrderItem[] }> {
  const query = tx
    .select({
      variantId: variants.id, productName: products.name, variantName: variants.name, sku: variants.sku,
      image: coverImage, priceSatang: variants.priceSatang, available: variants.inStock,
    })
    .from(variants)
    .innerJoin(products, and(eq(products.shopId, variants.shopId), eq(products.id, variants.productId)))
    .where(and(eq(variants.shopId, shopId), inArray(variants.id, lines.map((l) => l.variantId)), isNull(variants.retiredAt), eq(products.status, "published")))
    .orderBy(asc(variants.id));
  // While an order is written, the shop's price changes wait for it.
  const rows = lines.length === 0 ? [] : await (lock ? query.for("share", { of: variants }) : query);
  const found = new Map(rows.map((r) => [r.variantId, r]));
  const known = lines.flatMap(({ variantId, quantity }) => {
    const row = found.get(variantId);
    return row ? [{ ...row, quantity }] : [];
  });
  return {
    lines: known.map(({ variantId, productName, variantName, image, priceSatang, quantity, available }) => ({
      variantId, productName, variantName, image, priceSatang, quantity, available, max: limits.get(variantId) ?? null,
    })),
    missing: lines.map((l) => l.variantId).filter((id) => !found.has(id)),
    itemsSatang: sumItems(known.filter((k) => k.available)),
    items: known.map(({ variantId, productName, variantName, sku, priceSatang, quantity }) => ({ variantId, productName, variantName, sku, priceSatang, quantity })),
  };
}

export async function quote(shopId: string, lines: CartLine[]): Promise<Quote> {
  const merged = mergeLines(lines);
  const limits = await stockLimits(shopId, merged);
  const { lines: priced, missing, itemsSatang } = await withTx((tx) => priceLines(tx, shopId, merged, limits, false));
  return { lines: priced, missing, itemsSatang };
}

/** Either the exact items to write, or the quote the customer has to confirm first. */
async function confirmedItems(tx: Tx, shopId: string, lines: CartLine[], limits: Map<string, number>, seen: Seen): Promise<{ items: OrderItem[] } | { changed: Quote }> {
  const { items, ...current } = await priceLines(tx, shopId, lines, limits, true);
  const seenPrice = new Map(seen.map((s) => [s.variantId, s.priceSatang]));
  const same = current.missing.length === 0 && current.lines.every((l) => l.available && l.max === null && seenPrice.get(l.variantId) === l.priceSatang);
  return same ? { items } : { changed: current };
}

function cleanRecipient(r: Recipient): Required<Recipient> {
  const clean = { name: r.name.trim(), phone: normalizePhone(r.phone), address: r.address.trim(), note: r.note?.trim() ?? "" };
  if (!clean.name || !clean.address) throw new UserError("BAD_RECIPIENT", "กรุณาใส่ชื่อผู้รับและที่อยู่จัดส่ง");
  if (clean.name.length > 100 || clean.address.length > 500 || clean.note.length > 500) throw new UserError("BAD_RECIPIENT", "ชื่อ ที่อยู่ หรือหมายเหตุยาวเกินไป");
  return clean;
}

const recipientColumns = (r: Required<Recipient>) => ({ recipientName: r.name, phone: r.phone, address: r.address, note: r.note });
export const recipientOf = (o: typeof orders.$inferSelect): Required<Recipient> => ({ name: o.recipientName, phone: o.phone, address: o.address, note: o.note });

const insertItems = (tx: Tx, shopId: string, orderId: string, items: OrderItem[]) =>
  tx.insert(orderItems).values(items.map((item, position) => ({ shopId, orderId, position, ...item })));

export async function loadItems(tx: Tx, shopId: string, orderId: string): Promise<OrderItem[]> {
  return tx
    .select({
      variantId: orderItems.variantId, productName: orderItems.productName, variantName: orderItems.variantName,
      sku: orderItems.sku, priceSatang: orderItems.priceSatang, quantity: orderItems.quantity,
    })
    .from(orderItems)
    .where(and(eq(orderItems.shopId, shopId), eq(orderItems.orderId, orderId)))
    .orderBy(asc(orderItems.position));
}

/** Written in the same transaction as the order, so neither can exist without the other. */
async function record(tx: Tx, o: { shopId: string; id: string }, kind: "placed" | "edited" | "cancelled", detail: Record<string, unknown> = {}): Promise<void> {
  await tx.insert(orderEvents).values({ shopId: o.shopId, orderId: o.id, kind, detail });
  await tx.insert(notifications).values({ shopId: o.shopId, orderId: o.id, kind: kind === "placed" ? "new" : kind });
}

async function countAttempt(tx: Tx, shopId: string, ip: string | null): Promise<void> {
  if (!ip) return;
  const limit = Number(process.env.ORDER_LIMIT_PER_HOUR) || 30;
  const since = new Date(Date.now() - HOUR);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`order-ip:${shopId}:${ip}`}, 0))`);
  await tx.delete(orderAttempts).where(and(eq(orderAttempts.shopId, shopId), eq(orderAttempts.ip, ip), lt(orderAttempts.at, since)));
  const [row] = await tx.select({ n: count() }).from(orderAttempts)
    .where(and(eq(orderAttempts.shopId, shopId), eq(orderAttempts.ip, ip), gt(orderAttempts.at, since)));
  if (row!.n >= limit) throw new UserError("TOO_MANY_ORDERS", "มีการสั่งซื้อจากเครือข่ายนี้มากเกินไป กรุณารอสักครู่ หรือติดต่อร้านโดยตรง");
  await tx.insert(orderAttempts).values({ shopId, ip, at: new Date() });
}

function newNumber(): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date()).slice(2).replaceAll("-", "");
  // No 0, 1, I, L, O or U: people read these numbers out over the phone.
  return `${day}-${Array.from({ length: 4 }, () => "23456789ABCDEFGHJKMNPQRSTVWXYZ"[randomInt(30)]).join("")}`;
}

export async function placeOrder(
  c: { shopId: string; ip: string | null },
  i: { lines: CartLine[]; seen: Seen; recipient: Recipient; idempotencyKey: string },
): Promise<SubmitResult> {
  const { shopId } = c;
  const lines = mergeLines(i.lines);
  if (lines.length === 0) throw new UserError("BAD_CART", "ยังไม่มีสินค้าในตะกร้า");
  const recipient = cleanRecipient(i.recipient);
  const payloadHash = createHash("sha256")
    .update(JSON.stringify([[...lines].sort((a, b) => a.variantId.localeCompare(b.variantId)), recipient]))
    .digest("hex");
  const done = (o: { id: string; number: string; linkVersion: number }): SubmitResult =>
    ({ status: "ok", orderId: o.id, number: o.number, token: orderToken(o.id, o.linkVersion) });

  const limits = await stockLimits(shopId, lines);
  return withTx(async (tx) => {
    // The second of two simultaneous clicks waits here, then finds the first one's order.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`order-key:${shopId}:${i.idempotencyKey}`}, 0))`);
    const [existing] = await tx.select().from(orders).where(and(eq(orders.shopId, shopId), eq(orders.idempotencyKey, i.idempotencyKey)));
    if (existing) {
      if (existing.payloadHash !== payloadHash) throw new UserError("KEY_REUSED", "ออเดอร์นี้ส่งไปแล้ว กรุณาเปิดตะกร้าใหม่ถ้าต้องการสั่งเพิ่ม");
      return done(existing);
    }
    const priced = await confirmedItems(tx, shopId, lines, limits, i.seen);
    if ("changed" in priced) return { status: "changed", quote: priced.changed };
    await countAttempt(tx, shopId, c.ip);

    for (let attempt = 0; attempt < 10; attempt++) {
      const [order] = await tx
        .insert(orders)
        .values({ shopId, number: newNumber(), idempotencyKey: i.idempotencyKey, payloadHash, ...recipientColumns(recipient) })
        .onConflictDoNothing({ target: [orders.shopId, orders.number] })
        .returning();
      if (!order) continue;
      await insertItems(tx, shopId, order.id, priced.items);
      await record(tx, order, "placed");
      return done(order);
    }
    throw new Error("could not find a free order number");
  });
}

/** Locks the order. Everything a customer changes goes through here. */
async function openForCustomer(tx: Tx, shopId: string, i: { orderId: string; token: string; version: number }) {
  const [order] = isUuid(i.orderId)
    ? await tx.select().from(orders).where(and(eq(orders.shopId, shopId), eq(orders.id, i.orderId))).for("update")
    : [];
  if (!order || !isOrderToken(i.token, order.id, order.linkVersion)) throw new UserError("NOT_FOUND", "ไม่พบออเดอร์นี้ ลิงก์อาจถูกเปลี่ยน กรุณาติดต่อร้าน");
  if (order.status !== "new") throw new UserError("LOCKED", "ร้านรับเรื่องหรือปิดออเดอร์นี้แล้ว ถ้าต้องการแก้ไขกรุณาติดต่อร้าน");
  if (order.version !== i.version) throw new UserError("STALE", "ออเดอร์นี้ถูกแก้จากอีกหน้าหนึ่งแล้ว กรุณาตรวจรายการล่าสุด");
  return order;
}

export async function editOrder(
  c: { shopId: string },
  i: { orderId: string; token: string; version: number; lines: CartLine[]; seen: Seen; recipient: Recipient },
): Promise<SubmitResult> {
  const lines = mergeLines(i.lines);
  if (lines.length === 0) throw new UserError("BAD_CART", "ออเดอร์ต้องมีสินค้าอย่างน้อยหนึ่งรายการ ถ้าไม่ต้องการแล้วให้กดยกเลิกออเดอร์");
  const recipient = cleanRecipient(i.recipient);
  const limits = await stockLimits(c.shopId, lines);
  return withTx(async (tx) => {
    const order = await openForCustomer(tx, c.shopId, i);
    if (order.version > MAX_EDITS) throw new UserError("TOO_MANY_EDITS", "แก้ออเดอร์นี้หลายครั้งเกินไปแล้ว กรุณาติดต่อร้าน");
    const priced = await confirmedItems(tx, c.shopId, lines, limits, i.seen);
    if ("changed" in priced) return { status: "changed", quote: priced.changed };

    const mine = and(eq(orderItems.shopId, c.shopId), eq(orderItems.orderId, order.id));
    const before = await loadItems(tx, c.shopId, order.id);
    await tx.delete(orderItems).where(mine);
    await insertItems(tx, c.shopId, order.id, priced.items);
    await tx.update(orders).set({ ...recipientColumns(recipient), version: order.version + 1 }).where(and(eq(orders.shopId, c.shopId), eq(orders.id, order.id)));
    await record(tx, order, "edited", { before: { items: before, itemsSatang: sumItems(before), recipient: recipientOf(order) } });
    return { status: "ok", orderId: order.id, number: order.number, token: i.token };
  });
}

export async function cancelByCustomer(c: { shopId: string }, i: { orderId: string; token: string; version: number }): Promise<void> {
  await withTx(async (tx) => {
    const order = await openForCustomer(tx, c.shopId, i);
    await tx.update(orders).set({ status: "cancelled", version: order.version + 1, ...givingBack(order) }).where(and(eq(orders.shopId, c.shopId), eq(orders.id, order.id)));
    await record(tx, order, "cancelled");
  });
}

/** Null for a wrong id and for a wrong token alike, so neither reveals the other. */
export async function getCustomerOrder(shopId: string, orderId: string, token: string): Promise<CustomerOrder | null> {
  if (!isUuid(orderId)) return null;
  return withTx(async (tx) => {
    const [order] = await tx.select().from(orders).where(and(eq(orders.shopId, shopId), eq(orders.id, orderId)));
    if (!order || !isOrderToken(token, order.id, order.linkVersion)) return null;
    const items = await loadItems(tx, shopId, order.id);
    const { id, number, status, version, placedAt, shippingSatang } = order;
    return { id, number, status, version, placedAt, shippingSatang, recipient: recipientOf(order), items, itemsSatang: sumItems(items) };
  });
}
