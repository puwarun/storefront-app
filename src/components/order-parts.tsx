import { formatBaht } from "@/domain/money";

export const thaiTime = (date: Date) =>
  new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short", calendar: "gregory" }).format(date);

type Item = { variantId: string; productName: string; variantName: string; priceSatang: number; quantity: number };

export function ItemTable({ items, sku }: { items: (Item & { sku?: string })[]; sku?: boolean }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map((i) => (
        <li key={i.variantId} className="flex gap-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="break-words font-semibold">{i.productName}</p>
            <p className="text-soft">
              {i.variantName}, {formatBaht(i.priceSatang)} × {i.quantity}
              {sku && <span className="block text-sm">SKU {i.sku}</span>}
            </p>
          </div>
          <p className="shrink-0 font-semibold tabular-nums">{formatBaht(i.priceSatang * i.quantity)}</p>
        </li>
      ))}
    </ul>
  );
}

/** `shippingSatang` is null until the shop has agreed it with the customer. */
export function Totals({ itemsSatang, shippingSatang }: { itemsSatang: number; shippingSatang: number | null }) {
  return (
    <dl className="ml-auto mt-4 grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1 tabular-nums">
      {shippingSatang !== null && (
        <>
          <dt className="text-soft">ค่าสินค้า</dt>
          <dd className="text-right">{formatBaht(itemsSatang)}</dd>
          <dt className="text-soft">ค่าส่ง</dt>
          <dd className="text-right">{formatBaht(shippingSatang)}</dd>
        </>
      )}
      <dt className="self-end font-semibold">{shippingSatang === null ? "ค่าสินค้ารวม" : "ยอดรวม"}</dt>
      <dd className="text-right text-2xl font-bold" data-testid="total">{formatBaht(itemsSatang + (shippingSatang ?? 0))}</dd>
      {shippingSatang === null && <dd className="col-span-2 text-right text-soft">ยังไม่รวมค่าส่ง ร้านจะแจ้งให้ทราบก่อนยืนยัน</dd>}
    </dl>
  );
}
