import { and, asc, count, desc, eq, ilike, or, sql } from "drizzle-orm";
import type { Staff } from "@/auth/session";
import { withTx, type Tx } from "@/db/client";
import { notifications, orderEvents, orderItems, orders, users, type StockState } from "@/db/schema";
import { toArabicDigits } from "@/domain/money";
import { canMove, STATUS_LABEL, type OrderStatus } from "@/domain/order-status";
import { appUrl } from "@/lib/app-url";
import { UserError } from "@/lib/errors";
import { isUuid } from "@/lib/ids";
import { orderPath, orderToken } from "@/lib/order-link";
import { loadItems, recipientOf, sumItems, type CustomerOrder } from "./orders";
import { givingBack, linkedLines, requireStock, returnDue, taking } from "./stock";

export type OrderRow = {
  id: string;
  number: string;
  status: OrderStatus;
  recipientName: string;
  phone: string;
  totalSatang: number;
  pieces: number;
  placedAt: Date;
  alertFailed: boolean;
  stockStuck: boolean;
};
export type OrderEvent = { kind: (typeof orderEvents.$inferSelect)["kind"]; actorName: string | null; detail: Record<string, unknown>; at: Date };
export type StaffOrder = CustomerOrder & { events: OrderEvent[]; alertFailed: boolean; stockState: StockState | null; stockError: string | null };
type Ref = { id: string; version: number };

const PAGE_SIZE = 30;
const notFound = () => new UserError("NOT_FOUND", "ไม่พบออเดอร์นี้");
// Table names are spelled out: Drizzle drops them in single-table queries, and "id" would then mean n.id.
const alertFailed = sql<boolean>`exists (
  select 1 from ${notifications} n where n.shop_id = "orders"."shop_id" and n.order_id = "orders"."id" and n.status = 'failed')`;

export async function listOrders(
  shopId: string,
  f: { status?: OrderStatus; q?: string; page?: number },
): Promise<{ orders: OrderRow[]; hasMore: boolean; newCount: number }> {
  const text = toArabicDigits(f.q ?? "").trim().replace(/[\\%_]/g, "\\$&");
  const phone = text.replace(/[\s-]/g, "");
  return withTx(async (tx) => {
    const rows = await tx
      .select({
        id: orders.id, number: orders.number, status: orders.status, recipientName: orders.recipientName, phone: orders.phone, placedAt: orders.placedAt,
        totalSatang: sql<number>`(${orders.shippingSatang} + sum(${orderItems.priceSatang}::bigint * ${orderItems.quantity}))`.mapWith(Number),
        pieces: sql<number>`sum(${orderItems.quantity})`.mapWith(Number),
        alertFailed,
        stockStuck: sql<boolean>`coalesce(${orders.stockState} = 'stuck', false)`,
      })
      .from(orders)
      .innerJoin(orderItems, and(eq(orderItems.shopId, orders.shopId), eq(orderItems.orderId, orders.id)))
      .where(
        and(
          eq(orders.shopId, shopId),
          f.status && eq(orders.status, f.status),
          text ? or(ilike(orders.number, `%${text}%`), phone ? ilike(orders.phone, `%${phone}%`) : undefined) : undefined,
        ),
      )
      .groupBy(orders.id)
      .orderBy(desc(orders.placedAt), asc(orders.id))
      .limit(PAGE_SIZE + 1)
      .offset(((f.page ?? 1) - 1) * PAGE_SIZE);
    const [fresh] = await tx.select({ n: count() }).from(orders).where(and(eq(orders.shopId, shopId), eq(orders.status, "new")));
    return { orders: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE, newCount: fresh!.n };
  });
}

export async function getOrder(shopId: string, id: string): Promise<StaffOrder | null> {
  if (!isUuid(id)) return null;
  return withTx(async (tx) => {
    const [row] = await tx.select({ order: orders, alertFailed }).from(orders).where(and(eq(orders.shopId, shopId), eq(orders.id, id)));
    if (!row) return null;
    const { order } = row;
    const items = await loadItems(tx, shopId, id);
    const events = await tx
      .select({ kind: orderEvents.kind, actorName: users.name, detail: orderEvents.detail, at: orderEvents.at })
      .from(orderEvents)
      .leftJoin(users, and(eq(users.shopId, orderEvents.shopId), eq(users.id, orderEvents.actorUserId)))
      .where(and(eq(orderEvents.shopId, shopId), eq(orderEvents.orderId, id)))
      .orderBy(asc(orderEvents.at));
    return {
      id, number: order.number, status: order.status, version: order.version, placedAt: order.placedAt, shippingSatang: order.shippingSatang,
      recipient: recipientOf(order), items, itemsSatang: sumItems(items), alertFailed: row.alertFailed,
      stockState: order.stockState, stockError: order.stockError,
      events: events.map((e) => ({ ...e, detail: e.detail as Record<string, unknown> })),
    };
  });
}

type Order = typeof orders.$inferSelect;

async function lockOrder(tx: Tx, shopId: string, id: string): Promise<Order> {
  const [order] = isUuid(id) ? await tx.select().from(orders).where(and(eq(orders.shopId, shopId), eq(orders.id, id))).for("update") : [];
  if (!order) throw notFound();
  return order;
}

/** Refused when the screen they were looking at is out of date. */
async function lockForStaff(tx: Tx, staff: Staff, i: Ref, allowed: (status: OrderStatus) => boolean): Promise<Order> {
  const order = await lockOrder(tx, staff.shopId, i.id);
  if (!allowed(order.status)) throw new UserError("BAD_STATUS", `ทำรายการนี้ไม่ได้ เพราะสถานะของออเดอร์คือ "${STATUS_LABEL[order.status]}"`);
  if (order.version !== i.version) {
    throw new UserError(
      "STALE",
      order.status === "new" ? "ลูกค้าเพิ่งแก้ออเดอร์นี้ ตรวจรายการล่าสุดแล้วกดรับเรื่องอีกครั้ง" : "ออเดอร์นี้เพิ่งถูกแก้จากอีกหน้าจอ ตรวจข้อมูลล่าสุดแล้วลองอีกครั้ง",
    );
  }
  return order;
}

/** Every change by staff. */
async function change(
  staff: Staff,
  i: Ref,
  kind: OrderEvent["kind"],
  allowed: (status: OrderStatus) => boolean,
  work: (order: Order) => { set: Partial<typeof orders.$inferInsert>; detail?: Record<string, unknown> },
): Promise<void> {
  await withTx(async (tx) => {
    const order = await lockForStaff(tx, staff, i, allowed);
    const { set, detail = {} } = work(order);
    await tx.update(orders).set({ ...set, version: order.version + 1 }).where(and(eq(orders.shopId, staff.shopId), eq(orders.id, order.id)));
    await tx.insert(orderEvents).values({ shopId: staff.shopId, orderId: order.id, kind, actorUserId: staff.userId, detail });
  });
}

const moving = (to: OrderStatus) => (from: OrderStatus) => canMove(from, to);

/** Takes the goods from stock-app first, outside any transaction. If that is refused, the order stays as it was. */
export async function confirmOrder(staff: Staff, i: Ref & { shippingSatang: number }): Promise<void> {
  const take = await withTx(async (tx) => {
    const order = await lockForStaff(tx, staff, i, moving("confirmed"));
    if (order.stockState === "returning") throw new UserError("STOCK_BUSY", "กำลังคืนสต๊อกจากการรับเรื่องครั้งก่อน รอสักครู่แล้วลองใหม่");
    if (order.stockState === "stuck") throw new UserError("STOCK_STUCK", `คืนสต๊อกจากการรับเรื่องครั้งก่อนไม่ได้ (${order.stockError}) ตรวจใน stock-app แล้วกดลองคืนอีกครั้ง หรือยกเลิกแล้วให้ลูกค้าสั่งใหม่`);
    const lines = await linkedLines(tx, staff.shopId, order.id);
    const mine = and(eq(orders.shopId, staff.shopId), eq(orders.id, order.id));
    if (lines.length === 0) {
      if (order.stockState !== "taking") return null;
      // Nothing to take any more, but an earlier try may have taken something.
      await tx.update(orders).set(givingBack(order)).where(mine);
      return "settle-first";
    }
    const stock = requireStock();
    const next = taking(order);
    await tx.update(orders).set(next).where(mine);
    return { seq: next.stockSeq, ask: () => stock.issue({ ref: order.id, seq: next.stockSeq, number: order.number, lines }) };
  });
  if (take === "settle-first") {
    await returnDue();
    return confirmOrder(staff, i);
  }
  const doc = await take?.ask();
  await change(staff, i, "confirmed", moving("confirmed"), (order) => {
    // Someone else asked after us, or the goods went back while we waited.
    if (take && (order.stockState !== "taking" || order.stockSeq !== take.seq)) throw new UserError("STOCK_BUSY", "ออเดอร์นี้กำลังถูกรับเรื่องจากอีกหน้าจอ รีเฟรชแล้วตรวจอีกครั้ง");
    return {
      set: { status: "confirmed", shippingSatang: i.shippingSatang, ...(doc && { stockState: "taken" as const, stockError: null, stockTryAt: null }) },
      detail: { shippingSatang: i.shippingSatang, ...(doc && { stockDoc: doc.docNo }) },
    };
  });
}

export const setShipping = (staff: Staff, i: Ref & { shippingSatang: number }): Promise<void> =>
  change(staff, i, "shipping_changed", (status) => status === "confirmed", (order) => ({
    set: { shippingSatang: i.shippingSatang },
    detail: { from: order.shippingSatang, to: i.shippingSatang },
  }));

export const shipOrder = (staff: Staff, i: Ref): Promise<void> =>
  change(staff, i, "shipped", moving("shipped"), () => ({ set: { status: "shipped" } }));

export async function cancelOrder(staff: Staff, i: Ref & { reason: string }): Promise<void> {
  const reason = i.reason.trim();
  if (!reason) throw new UserError("NO_REASON", "กรุณาใส่เหตุผลที่ยกเลิก");
  await change(staff, i, "cancelled", moving("cancelled"), (order) => ({ set: { status: "cancelled", ...givingBack(order) }, detail: { reason } }));
}

const linkFor = (id: string, linkVersion: number) => new URL(orderPath(id, orderToken(id, linkVersion)), appUrl()).toString();

export async function getOrderLink(staff: Staff, id: string): Promise<string> {
  const order = await withTx((tx) => lockOrder(tx, staff.shopId, id));
  return linkFor(order.id, order.linkVersion);
}

/** The previous link stops working at once. */
export async function renewOrderLink(staff: Staff, id: string): Promise<string> {
  return withTx(async (tx) => {
    const order = await lockOrder(tx, staff.shopId, id);
    const linkVersion = order.linkVersion + 1;
    await tx.update(orders).set({ linkVersion }).where(and(eq(orders.shopId, staff.shopId), eq(orders.id, id)));
    await tx.insert(orderEvents).values({ shopId: staff.shopId, orderId: id, kind: "link_renewed", actorUserId: staff.userId });
    return linkFor(id, linkVersion);
  });
}
