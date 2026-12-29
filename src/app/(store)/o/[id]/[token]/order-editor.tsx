"use client";

import { useState } from "react";
import { addLine, setQuantity, type CartLine } from "@/cart/store";
import { useQuote } from "@/cart/use-quote";
import { Photo } from "@/components/photo";
import { Quantity } from "@/components/quantity";
import { hasChanges, orderable, QuoteChanges } from "@/components/quote-changes";
import { readRecipient, RecipientFields } from "@/components/recipient-fields";
import { StockShort } from "@/components/stock-short";
import { formatBaht } from "@/domain/money";
import type { VariantHit } from "@/services/catalog";
import type { CustomerOrder, Quote } from "@/services/orders";
import { editOrderAction, searchAction } from "../../../actions";

/** Works on its own copy of the order. The shopping cart is not touched. */
export function OrderEditor({ order, token, onDone }: { order: CustomerOrder; token: string; onDone: (message?: string | null) => void }) {
  const [lines, setLines] = useState<CartLine[]>(order.items.map(({ variantId, quantity }) => ({ variantId, quantity })));
  const { quote, setQuote, error, fresh, retry } = useQuote(lines);
  const [change, setChange] = useState<{ before: Quote; now: Quote } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const ordered = new Map(order.items.map((i) => [i.variantId, i]));
  const priced = new Map(quote?.lines.map((l) => [l.variantId, l]));
  const usable = lines.filter((l) => priced.get(l.variantId)?.available);
  const maxOf = (l: CartLine) => priced.get(l.variantId)?.max ?? null;
  const isShort = (l: CartLine) => maxOf(l) !== null && l.quantity > maxOf(l)!;
  const total = usable.reduce((sum, l) => sum + priced.get(l.variantId)!.priceSatang * l.quantity, 0);
  const remove = (id: string) => setLines((all) => all.filter((l) => l.variantId !== id));

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const recipient = readRecipient(new FormData(event.currentTarget));
    setSaving(true);
    setMessage(null);
    try {
      const result = await editOrderAction({
        orderId: order.id, token, version: order.version, lines: usable, recipient,
        seen: usable.map(({ variantId }) => ({ variantId, priceSatang: priced.get(variantId)!.priceSatang })),
      });
      if (result.ok && result.data.status === "ok") return onDone();
      if (result.ok && result.data.status === "changed") {
        const now = result.data.quote;
        setChange(hasChanges(quote!, now) ? { before: quote!, now } : null);
        setQuote(orderable(now));
        const keep = new Set(orderable(now).lines.map((l) => l.variantId));
        setLines((all) => all.filter((l) => keep.has(l.variantId)));
      }
      if (!result.ok) {
        // The order moved on without us: show what it is now.
        if (["LOCKED", "STALE", "NOT_FOUND"].includes(result.code ?? "")) return onDone(result.message);
        setMessage(result.message);
      }
    } catch {
      setMessage("บันทึกไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    }
    setSaving(false);
  }

  return (
    <div className="grid gap-6">
      <h2 className="text-xl font-bold">แก้ออเดอร์</h2>
      {error && <div role="alert" className="note note-error"><p>{error}</p><button className="btn btn-quiet mt-3" onClick={retry}>ลองอีกครั้ง</button></div>}
      <ul className="divide-y divide-line border-y border-line">
        {lines.map(({ variantId, quantity }) => {
          const was = ordered.get(variantId);
          const now = priced.get(variantId);
          const name = now?.productName ?? was?.productName ?? "";
          const gone = quote && fresh && !now?.available;
          return (
            <li key={variantId} className="py-3">
              <p className="break-words font-semibold">{name}</p>
              <p className="text-soft">
                {now?.variantName ?? was?.variantName}, {formatBaht(now?.priceSatang ?? was?.priceSatang ?? 0)}
                {was && now && was.priceSatang !== now.priceSatang && <span className="font-semibold text-chili"> ราคาเปลี่ยนจาก {formatBaht(was.priceSatang)}</span>}
              </p>
              {gone ? (
                <p className="mt-1 font-semibold text-chili">ของหมดหรือเลิกขาย จะถูกเอาออกเมื่อบันทึก</p>
              ) : (
                <div className="mt-2"><Quantity value={quantity} of={name} onRemove={() => remove(variantId)} onChange={(n) => setLines((all) => setQuantity(all, variantId, n))} /></div>
              )}
              {!gone && isShort({ variantId, quantity }) && <StockShort max={now!.max!} of={name} onFix={(n) => setLines((all) => setQuantity(all, variantId, n))} />}
            </li>
          );
        })}
      </ul>
      <AddProducts onAdd={(id) => setLines((all) => addLine(all, id, 1))} />
      <form onSubmit={save} className="grid gap-6">
        <RecipientFields initial={order.recipient} />
        <dl className="grid grid-cols-[1fr_auto] gap-x-6 tabular-nums">
          <dt className="text-soft">ค่าสินค้าเดิม</dt>
          <dd className="text-right">{formatBaht(order.itemsSatang)}</dd>
          <dt className="self-end font-semibold">ค่าสินค้าใหม่</dt>
          <dd className="text-right text-2xl font-bold" data-testid="new-total">{quote && fresh ? formatBaht(total) : "…"}</dd>
          <dd className="col-span-2 text-right text-soft">คิดตามราคาปัจจุบัน ยังไม่รวมค่าส่ง</dd>
        </dl>
        {change && <QuoteChanges {...change} />}
        {message && <p role="alert" className="note note-error">{message}</p>}
        {lines.length > 0 && usable.length === 0 && quote && fresh && <p>ไม่เหลือสินค้าที่สั่งได้ เพิ่มสินค้าอื่น หรือกลับไปยกเลิกออเดอร์</p>}
        {lines.length === 0 && <p>ออเดอร์ต้องมีสินค้าอย่างน้อยหนึ่งรายการ ถ้าไม่ต้องการแล้ว กลับไปกดยกเลิกออเดอร์</p>}
        <div className="flex flex-wrap gap-3">
          <button className="btn btn-main" disabled={saving || !fresh || usable.length === 0 || usable.some(isShort)}>{saving ? "กำลังบันทึก…" : "บันทึกการแก้ไข"}</button>
          <button type="button" className="btn btn-quiet" disabled={saving} onClick={() => onDone()}>ไม่แก้แล้ว</button>
        </div>
      </form>
    </div>
  );
}

function AddProducts({ onAdd }: { onAdd: (variantId: string) => void }) {
  const [hits, setHits] = useState<VariantHit[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  async function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get("q")).trim();
    if (!q) return;
    try {
      const result = await searchAction(q);
      setHits(result.ok ? result.data : null);
      setMessage(result.ok ? (result.data.length ? null : "ไม่พบสินค้าที่มีของ") : result.message);
    } catch {
      setMessage("ค้นหาไม่สำเร็จ ลองอีกครั้ง");
    }
  }
  return (
    <section>
      <form onSubmit={search}>
        <label className="font-semibold" htmlFor="add-q">เพิ่มสินค้าในออเดอร์</label>
        <div className="mt-1 flex gap-2">
          <input id="add-q" name="q" type="search" className="field" maxLength={100} placeholder="ชื่อสินค้าหรือรหัส" />
          <button className="btn btn-quiet shrink-0">ค้นหา</button>
        </div>
      </form>
      <p role="status" className="mt-2">{message}</p>
      {hits && hits.length > 0 && (
        <ul className="divide-y divide-line">
          {hits.map((h) => (
            <li key={h.variantId} className="flex items-center gap-3 py-2">
              <Photo file={h.image} alt="" small className="size-12 shrink-0 rounded-sm" />
              <p className="min-w-0 flex-1 break-words">{h.productName}<span className="block text-soft">{h.variantName}, {formatBaht(h.priceSatang)}</span></p>
              <button className="btn btn-quiet shrink-0" aria-label={`เพิ่ม ${h.productName}`} onClick={() => onAdd(h.variantId)}>เพิ่ม</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
