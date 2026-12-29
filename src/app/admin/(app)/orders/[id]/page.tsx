import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ItemTable, thaiTime, Totals } from "@/components/order-parts";
import { formatBaht } from "@/domain/money";
import { STATUS_LABEL } from "@/domain/order-status";
import { requireStaff } from "@/lib/request";
import { getOrder, type OrderEvent, type StaffOrder } from "@/services/order-admin";
import { OrderActions } from "./order-actions";

export const metadata: Metadata = { title: "รายละเอียดออเดอร์" };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { shopId } = await requireStaff();
  const order = await getOrder(shopId, (await params).id);
  if (!order) notFound();
  const { recipient } = order;
  return (
    <>
      <Link href="/admin/orders" className="link">ออเดอร์ทั้งหมด</Link>
      <h1 className="mt-2 text-2xl font-bold tabular-nums">{order.number}</h1>
      <p>{STATUS_LABEL[order.status]}, สั่งเมื่อ {thaiTime(order.placedAt)}</p>
      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div>
          <ItemTable items={order.items} sku />
          <Totals itemsSatang={order.itemsSatang} shippingSatang={order.status === "new" ? null : order.shippingSatang} />
          {order.stockState && order.stockState !== "stuck" && (order.status !== "new" || order.stockError) && (
            <p className={`mt-4 ${order.stockError ? "note note-warn" : ""}`}>
              {STOCK[order.stockState]}{order.stockError && ` ระบบจะลองใหม่ให้เอง (${order.stockError})`}
            </p>
          )}
          <section className="mt-8">
            <h2 className="font-bold">จัดส่งถึง</h2>
            <p className="break-words">{recipient.name}</p>
            <p><a className="link" href={`tel:${recipient.phone}`}>{recipient.phone}</a></p>
            <p className="whitespace-pre-line break-words">{recipient.address}</p>
            {recipient.note && <p className="note note-warn mt-3 whitespace-pre-line break-words">หมายเหตุ: {recipient.note}</p>}
          </section>
          <section className="mt-8">
            <h2 className="font-bold">ประวัติ</h2>
            <ul className="mt-2 grid gap-3">
              {order.events.map((e, i) => (
                <li key={i} className="border-l-4 border-line pl-3">
                  <p><span className="font-semibold">{EVENT[e.kind]}</span> <span className="text-soft">โดย{e.actorName ?? "ลูกค้า"}, {thaiTime(e.at)}</span></p>
                  <Detail event={e} />
                </li>
              ))}
            </ul>
          </section>
        </div>
        <OrderActions key={order.status} order={{ id: order.id, version: order.version, status: order.status, itemsSatang: order.itemsSatang, shippingSatang: order.shippingSatang, alertFailed: order.alertFailed, stockStuck: order.stockState === "stuck" ? order.stockError ?? "" : null }} />
      </div>
    </>
  );
}

const STOCK: Record<NonNullable<StaffOrder["stockState"]>, string> = {
  taking: "กำลังตรวจสต๊อก", taken: "ตัดสต๊อกแล้ว", returning: "กำลังคืนสต๊อก", returned: "คืนสต๊อกแล้ว", stuck: "ยังไม่ได้คืนสต๊อก",
};

const EVENT: Record<OrderEvent["kind"], string> = {
  placed: "สั่งซื้อ", edited: "แก้ออเดอร์", confirmed: "รับเรื่อง", shipping_changed: "แก้ค่าส่ง", shipped: "ส่งแล้ว", cancelled: "ยกเลิก", link_renewed: "ออกลิงก์ใหม่",
};

type Before = { items: { productName: string; variantName: string; quantity: number }[]; itemsSatang: number; recipient: { name: string; phone: string; address: string } };

function Detail({ event: { kind, detail } }: { event: OrderEvent }) {
  if (kind === "confirmed") return <p>ค่าส่ง {formatBaht(Number(detail.shippingSatang))}{detail.stockDoc ? `, ตัดสต๊อก ${String(detail.stockDoc)}` : ""}</p>;
  if (kind === "shipping_changed") return <p>จาก {formatBaht(Number(detail.from))} เป็น {formatBaht(Number(detail.to))}</p>;
  if (kind === "cancelled" && detail.reason) return <p className="break-words">เหตุผล: {String(detail.reason)}</p>;
  if (kind !== "edited") return null;
  const { items, itemsSatang, recipient } = detail.before as Before;
  return (
    <details>
      <summary>ดูของเดิม</summary>
      <ul className="list-disc pl-5">{items.map((i, n) => <li key={n}>{i.productName} ({i.variantName}) × {i.quantity}</li>)}</ul>
      <p>ค่าสินค้า {formatBaht(itemsSatang)}</p>
      <p className="break-words">{recipient.name}, {recipient.phone}, {recipient.address}</p>
    </details>
  );
}
