import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ItemTable, thaiTime, Totals } from "@/components/order-parts";
import { STATUS_LABEL } from "@/domain/order-status";
import { getCustomerOrder } from "@/services/orders";
import { getShop } from "@/services/shop";
import { CopyLink, CustomerActions } from "./customer-actions";

export const metadata: Metadata = { title: "ออเดอร์ของคุณ", robots: { index: false, follow: false } };

export default async function OrderPage({ params }: { params: Promise<{ id: string; token: string }> }) {
  const { id, token } = await params;
  const shop = await getShop();
  const order = await getCustomerOrder(shop.id, id, token);
  if (!order) notFound();
  const { recipient, status } = order;

  return (
    <div className="mx-auto max-w-2xl">
      <p className="text-soft">เลขออเดอร์</p>
      <p className="text-3xl font-bold tabular-nums">{order.number}</p>
      <p className="text-soft">สั่งเมื่อ {thaiTime(order.placedAt)}</p>

      <section className="my-6 rounded-md bg-tile px-4 py-4">
        <h1 className="text-xl font-bold">{STATUS_LABEL[status]}</h1>
        <p className="mt-1">
          {{
            new: "ร้านจะติดต่อกลับเพื่อยืนยันยอดและค่าส่ง ระหว่างนี้ยังแก้หรือยกเลิกได้",
            confirmed: "ถ้าต้องการแก้ไข กรุณาติดต่อร้านโดยตรง",
            shipped: "ร้านส่งของให้แล้ว",
            cancelled: "ออเดอร์นี้ถูกยกเลิกแล้ว ถ้ามีข้อสงสัยกรุณาติดต่อร้าน",
          }[status]}
        </p>
        {shop.afterOrderText && status === "new" && <p className="mt-2 whitespace-pre-line break-words">{shop.afterOrderText}</p>}
        {(shop.phone || shop.lineId) && (
          <p className="mt-2 flex flex-wrap gap-x-4">
            {shop.phone && <a className="link font-semibold" href={`tel:${shop.phone}`}>โทร {shop.phone}</a>}
            {shop.lineId && <span className="font-semibold">LINE {shop.lineId}</span>}
          </p>
        )}
      </section>

      <CustomerActions order={order} token={token}>
        <ItemTable items={order.items} />
        <Totals itemsSatang={order.itemsSatang} shippingSatang={status === "confirmed" || status === "shipped" ? order.shippingSatang : null} />
        <h2 className="mt-8 font-bold">จัดส่งถึง</h2>
        <p className="break-words">{recipient.name}, {recipient.phone}</p>
        <p className="whitespace-pre-line break-words">{recipient.address}</p>
        {recipient.note && <p className="mt-2 whitespace-pre-line break-words text-soft">หมายเหตุ: {recipient.note}</p>}
      </CustomerActions>

      <section className="mt-8 border-t border-line pt-5">
        <p>เก็บลิงก์หน้านี้ไว้เพื่อกลับมาดูสถานะ ใครมีลิงก์นี้จะเห็นชื่อและที่อยู่ของคุณ</p>
        <CopyLink />
      </section>
    </div>
  );
}
