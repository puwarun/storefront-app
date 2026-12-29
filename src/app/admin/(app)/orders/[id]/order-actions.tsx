"use client";

import { useState } from "react";
import { Message } from "@/components/message";
import { useAction } from "@/components/use-action";
import { formatBaht, parseBaht } from "@/domain/money";
import type { OrderStatus } from "@/domain/order-status";
import { cancelOrderAction, confirmOrderAction, orderLinkAction, renewLinkAction, resolveStockAction, retryAlertAction, setShippingAction, shipOrderAction } from "../../../actions";

type Props = { order: { id: string; version: number; status: OrderStatus; itemsSatang: number; shippingSatang: number; alertFailed: boolean; stockStuck: string | null } };

function readBaht(text: string): number | null {
  try {
    return parseBaht(text);
  } catch {
    return null;
  }
}

export function OrderActions({ order }: Props) {
  const { run, busy, error, setError } = useAction();
  const [typed, setTyped] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [shippingOut, setShippingOut] = useState(false);
  // A new order starts blank: a ready-made 0 is too easy to accept as free shipping.
  const shipping = typed ?? (order.status === "new" ? "" : String(order.shippingSatang / 100));
  const fee = readBaht(shipping);
  // Shipped orders cannot be changed, so a fee that was typed but not saved must be settled first.
  const unsaved = fee !== order.shippingSatang;
  const ref = { id: order.id, version: order.version };
  const open = order.status === "new" || order.status === "confirmed";

  function withShipping(send: (i: typeof ref & { shippingSatang: number }) => ReturnType<typeof confirmOrderAction>) {
    try {
      const shippingSatang = parseBaht(shipping);
      run(() => send({ ...ref, shippingSatang }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <aside className="grid content-start gap-6">
      <Message error={error} />
      {open && (
        <section className="grid gap-3 rounded-md bg-tile p-4">
          <label className="grid gap-1 font-semibold">
            ค่าส่ง (บาท)
            <input className="field font-normal" inputMode="decimal" value={shipping} onChange={(e) => setTyped(e.target.value)} />
          </label>
          {order.status === "new" ? (
            <>
              <p className="text-soft">ตกลงค่าส่งกับลูกค้าก่อน ถ้าส่งฟรีให้ใส่ 0 หลังรับเรื่องแล้วลูกค้าจะแก้ออเดอร์เองไม่ได้</p>
              <button className="btn btn-main" disabled={busy || !shipping.trim()} onClick={() => withShipping(confirmOrderAction)}>
                {!shipping.trim() ? "ใส่ค่าส่งก่อนรับเรื่อง" : fee === null ? "รับเรื่อง" : `รับเรื่อง ยอดรวม ${formatBaht(order.itemsSatang + fee)}`}
              </button>
            </>
          ) : (
            <>
              <button className="btn btn-quiet" disabled={busy || !unsaved} onClick={() => withShipping(setShippingAction)}>บันทึกค่าส่ง</button>
              {unsaved && <p>ค่าส่งที่แก้ยังไม่ได้บันทึก บันทึกก่อนกดส่งแล้ว</p>}
              {shippingOut && !unsaved ? (
                <>
                  <p className="font-semibold">ยอดรวม {formatBaht(order.itemsSatang + order.shippingSatang)} กดยืนยันแล้วแก้ค่าส่งหรือยกเลิกไม่ได้อีก</p>
                  <button className="btn btn-main" disabled={busy} onClick={() => run(() => shipOrderAction(ref))}>ยืนยันว่าส่งแล้ว</button>
                  <button className="btn btn-quiet" onClick={() => setShippingOut(false)}>ยังไม่ส่ง</button>
                </>
              ) : (
                <button className="btn btn-main" disabled={busy || unsaved} onClick={() => setShippingOut(true)}>ส่งแล้ว</button>
              )}
            </>
          )}
        </section>
      )}
      {order.stockStuck !== null && (
        <section className="note note-error grid gap-3">
          <p className="font-semibold">คืนสต๊อกอัตโนมัติไม่ได้</p>
          <p>{order.stockStuck}</p>
          <p>ตรวจยอดใน stock-app ก่อน ถ้าของถูกนับหรือคืนไปแล้ว ไม่ต้องคืนซ้ำ</p>
          <button className="btn btn-quiet" disabled={busy} onClick={() => run(() => resolveStockAction({ id: order.id, how: "retry" }))}>ลองคืนอีกครั้ง</button>
          {order.status === "cancelled" && <button className="btn btn-quiet" disabled={busy} onClick={() => run(() => resolveStockAction({ id: order.id, how: "settled" }))}>จัดการใน stock-app แล้ว</button>}
        </section>
      )}
      {order.alertFailed && (
        <section className="note note-error grid gap-3">
          <p className="font-semibold">แจ้งเตือนไม่สำเร็จ</p>
          <button className="btn btn-quiet" disabled={busy} onClick={() => run(() => retryAlertAction(order.id))}>ลองแจ้งเตือนอีกครั้ง</button>
        </section>
      )}
      <CustomerLink id={order.id} />
      {open && !cancelling && <button className="btn btn-danger" onClick={() => setCancelling(true)}>ยกเลิกออเดอร์</button>}
      {open && cancelling && (
        <form className="note note-error grid gap-3" onSubmit={(event) => {
          event.preventDefault();
          const reason = new FormData(event.currentTarget).get("reason");
          run(() => cancelOrderAction({ ...ref, reason }));
        }}>
          <label className="grid gap-1 font-semibold">
            เหตุผลที่ยกเลิก
            <input className="field font-normal" name="reason" required maxLength={500} />
          </label>
          <p>ลูกค้าไม่เห็นเหตุผลนี้ ยกเลิกแล้วเปิดกลับมาไม่ได้</p>
          <div className="flex flex-wrap gap-3">
            <button className="btn btn-danger" disabled={busy}>ยืนยันยกเลิก</button>
            <button type="button" className="btn btn-quiet" onClick={() => setCancelling(false)}>ไม่ยกเลิก</button>
          </div>
        </form>
      )}
    </aside>
  );
}

/** The link opens the order for whoever has it, so it is fetched only when staff ask for it. */
function CustomerLink({ id }: { id: string }) {
  const { run, busy, error } = useAction();
  const [link, setLink] = useState("");
  const [asking, setAsking] = useState(false);
  const [copied, setCopied] = useState(false);
  const show = (url: string) => { setLink(url); setAsking(false); setCopied(false); };
  return (
    <section className="grid gap-3">
      <h2 className="font-bold">ลิงก์ของลูกค้า</h2>
      <Message error={error} />
      {link && (
        <>
          <input className="field" readOnly value={link} aria-label="ลิงก์ของลูกค้า" onFocus={(e) => e.currentTarget.select()} />
          <button className="btn btn-quiet" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => {})}>{copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}</button>
        </>
      )}
      {!link && <button className="btn btn-quiet" disabled={busy} onClick={() => run(() => orderLinkAction(id), show)}>แสดงลิงก์</button>}
      {asking ? (
        <div className="note note-warn grid gap-3">
          <p>ลิงก์เดิมจะใช้ไม่ได้ทันที ต้องส่งลิงก์ใหม่ให้ลูกค้า</p>
          <button className="btn btn-main" disabled={busy} onClick={() => run(() => renewLinkAction(id), show)}>ยืนยันออกลิงก์ใหม่</button>
          <button className="btn btn-quiet" onClick={() => setAsking(false)}>ไม่ออกลิงก์ใหม่</button>
        </div>
      ) : (
        <button className="btn btn-quiet" onClick={() => setAsking(true)}>ออกลิงก์ใหม่</button>
      )}
    </section>
  );
}
