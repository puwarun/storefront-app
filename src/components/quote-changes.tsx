import { formatBaht } from "@/domain/money";
import type { Quote } from "@/services/orders";

/** What is different between the prices the customer saw and the prices now. */
export function QuoteChanges({ before, now }: { before: Quote; now: Quote }) {
  const old = new Map(before.lines.map((l) => [l.variantId, l]));
  const gone = now.missing.map((id) => old.get(id)?.productName ?? "สินค้าที่เลิกขาย");
  return (
    <div role="alert" className="note note-warn">
      <p className="font-semibold">ยังไม่ได้ส่ง เพราะร้านเพิ่งเปลี่ยนข้อมูลสินค้า</p>
      <ul className="mt-1 list-disc pl-5">
        {now.lines.map((l) => {
          const was = old.get(l.variantId)?.priceSatang;
          if (!l.available) return <li key={l.variantId}>{l.productName} ของหมด เอาออกให้แล้ว</li>;
          if (was === undefined || was === l.priceSatang) return null;
          return <li key={l.variantId}>{l.productName} เดิม {formatBaht(was)} ตอนนี้ {formatBaht(l.priceSatang)}</li>;
        })}
        {gone.map((name, i) => <li key={i}>{name} ร้านเลิกขายแล้ว เอาออกให้แล้ว</li>)}
      </ul>
      <p className="mt-1">ตรวจยอดใหม่ แล้วกดยืนยันอีกครั้ง</p>
    </div>
  );
}

/** Whether there is anything for QuoteChanges to tell. A shortage is shown on its own line instead. */
export const hasChanges = (before: Quote, now: Quote): boolean => {
  const old = new Map(before.lines.map((l) => [l.variantId, l.priceSatang]));
  return now.missing.length > 0 || now.lines.some((l) => !l.available || old.get(l.variantId) !== l.priceSatang);
};

/** The quote that is left after dropping what can no longer be ordered. */
export const orderable = (q: Quote): Quote => ({ ...q, missing: [], lines: q.lines.filter((l) => l.available) });
