"use client";

import Link from "next/link";
import { useState } from "react";
import { setQuantity } from "@/cart/store";
import { updateCart, useCart } from "@/cart/use-cart";
import { useQuote } from "@/cart/use-quote";
import { Totals } from "@/components/order-parts";
import { Photo } from "@/components/photo";
import { Quantity } from "@/components/quantity";
import { StockShort } from "@/components/stock-short";
import { formatBaht } from "@/domain/money";

export function EmptyCart() {
  return (
    <div className="py-8">
      <p className="text-lg">ยังไม่มีสินค้าในตะกร้า</p>
      <Link href="/" className="btn btn-main mt-4">เลือกสินค้า</Link>
    </div>
  );
}

export function CartView() {
  const cart = useCart();
  const [removed, setRemoved] = useState(0);
  const { quote, error, retry } = useQuote(cart, ({ missing }) => {
    if (missing.length === 0) return;
    updateCart((lines) => lines.filter((l) => !missing.includes(l.variantId)));
    setRemoved((n) => n + missing.length);
  });

  if (!cart) return <p className="text-soft">กำลังเปิดตะกร้า…</p>;
  const notice = removed > 0 && (
    <p role="status" className="note note-warn mb-4">เอาออกจากตะกร้าแล้ว {removed} รายการ เพราะร้านเลิกขายแล้ว</p>
  );
  if (cart.length === 0) return <>{notice}<EmptyCart /></>;
  const failure = error && (
    <div role="alert" className="note note-error mb-4">
      <p>{error}</p>
      <button className="btn btn-quiet mt-3" onClick={retry}>ลองอีกครั้ง</button>
    </div>
  );
  if (!quote) return failure || <p className="text-soft">กำลังตรวจราคาล่าสุด…</p>;

  const quantityOf = new Map(cart.map((l) => [l.variantId, l.quantity]));
  const lines = quote.lines.filter((l) => quantityOf.has(l.variantId)).map((l) => ({ ...l, quantity: quantityOf.get(l.variantId)! }));
  const soldOut = lines.filter((l) => !l.available);
  // The last answer may be a moment old: a quantity already brought down to its limit no longer counts.
  const isShort = (l: (typeof lines)[number]) => l.available && l.max !== null && l.quantity > l.max;
  const total = lines.filter((l) => l.available).reduce((sum, l) => sum + l.priceSatang * l.quantity, 0);
  const remove = (ids: string[]) => updateCart((all) => all.filter((l) => !ids.includes(l.variantId)));

  return (
    <>
      {notice}
      {failure}
      <ul className="divide-y divide-line border-y border-line">
        {lines.map((l) => (
          <li key={l.variantId} className="flex gap-4 py-4">
            <Photo file={l.image} alt="" small className="size-20 shrink-0 rounded-sm" />
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold">{l.productName}</p>
              <p className="text-soft">{l.variantName}, {formatBaht(l.priceSatang)}</p>
              {l.available ? (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <Quantity value={l.quantity} of={l.productName} onRemove={() => remove([l.variantId])}
                    onChange={(n) => updateCart((all) => setQuantity(all, l.variantId, n))} />
                  <span className="font-semibold tabular-nums">{formatBaht(l.priceSatang * l.quantity)}</span>
                </div>
              ) : (
                <p className="mt-2 font-semibold text-chili">ของหมด ไม่คิดในยอดนี้</p>
              )}
              {isShort(l) && <StockShort max={l.max!} of={l.productName} onFix={(n) => updateCart((all) => setQuantity(all, l.variantId, n))} />}
            </div>
          </li>
        ))}
      </ul>
      <Totals itemsSatang={total} shippingSatang={null} />
      <div className="mt-6 flex justify-end">
        {soldOut.length > 0 ? (
          <button className="btn btn-main w-full sm:w-auto" onClick={() => remove(soldOut.map((l) => l.variantId))}>เอาของหมดออก {soldOut.length} รายการ</button>
        ) : lines.some(isShort) ? (
          <p className="font-semibold">ลดจำนวนสินค้าที่เหลือไม่พอก่อน แล้วจึงกรอกข้อมูลจัดส่งได้</p>
        ) : (
          <Link href="/checkout" className="btn btn-main w-full sm:w-auto">กรอกข้อมูลจัดส่ง</Link>
        )}
      </div>
    </>
  );
}
