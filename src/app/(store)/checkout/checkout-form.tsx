"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { updateCart, useCart } from "@/cart/use-cart";
import { useQuote } from "@/cart/use-quote";
import { ItemTable, Totals } from "@/components/order-parts";
import { hasChanges, orderable, QuoteChanges } from "@/components/quote-changes";
import { readRecipient, RecipientFields } from "@/components/recipient-fields";
import { isUuid } from "@/lib/ids";
import type { Quote } from "@/services/orders";
import { placeOrderAction } from "../actions";
import { EmptyCart } from "../cart/cart-view";

const KEY = "order-key";
const DAY = 86_400_000;
let memoryKey: string | undefined;

/**
 * Kept beside the cart, for every tab: sending again after a lost answer finds the same order instead of
 * making a second one. After a day an equal order is more likely a new one.
 */
function orderKey(): string {
  try {
    const [saved, at] = (localStorage.getItem(KEY) ?? "").split(" ");
    if (saved && isUuid(saved) && Date.now() - Number(at) < DAY) return saved;
    const key = crypto.randomUUID();
    localStorage.setItem(KEY, `${key} ${Date.now()}`);
    return key;
  } catch {
    return (memoryKey ??= crypto.randomUUID());
  }
}

function forgetKey(): void {
  memoryKey = undefined;
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

export function CheckoutForm() {
  const router = useRouter();
  const cart = useCart();
  const { quote, setQuote, error: quoteError, fresh, retry } = useQuote(cart);
  const [change, setChange] = useState<{ before: Quote; now: Quote } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  if (sending && cart?.length === 0) return <p className="text-lg">ส่งออเดอร์แล้ว กำลังเปิดหน้าออเดอร์…</p>;
  if (!cart) return <p className="text-soft">กำลังเปิดตะกร้า…</p>;
  if (cart.length === 0) return <>{change && <div className="mb-4"><QuoteChanges {...change} /></div>}<EmptyCart /></>;
  const failure = quoteError && (
    <div role="alert" className="note note-error">
      <p>{quoteError}</p>
      <button type="button" className="btn btn-quiet mt-3" onClick={retry}>ลองอีกครั้ง</button>
    </div>
  );
  if (!quote) return failure || <p className="text-soft">กำลังตรวจราคาล่าสุด…</p>;

  const short = quote.lines.filter((l) => l.available && l.max !== null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSending(true);
    setMessage(null);
    try {
      const result = await placeOrderAction({
        lines: cart,
        seen: quote!.lines.map(({ variantId, priceSatang }) => ({ variantId, priceSatang })),
        recipient: readRecipient(form),
        idempotencyKey: orderKey(),
        website: String(form.get("website") ?? ""),
      });
      if (!result.ok) {
        if (result.code === "KEY_REUSED") forgetKey();
        setMessage(result.code === "KEY_REUSED" ? "ออเดอร์ก่อนหน้านี้ส่งถึงร้านแล้ว ถ้าต้องการสั่งอีกใบด้วยข้อมูลนี้ ให้กดส่งอีกครั้ง" : result.message);
      } else if (result.data.status === "changed") {
        const now = result.data.quote;
        setChange(hasChanges(quote!, now) ? { before: quote!, now } : null);
        setQuote(orderable(now));
        const keep = new Set(orderable(now).lines.map((l) => l.variantId));
        updateCart((lines) => lines.filter((l) => keep.has(l.variantId)));
      } else {
        forgetKey();
        updateCart(() => []);
        // Replaces this page, so going back does not land on a form that was already sent.
        router.replace(`/o/${result.data.orderId}/${result.data.token}`);
        return;
      }
    } catch {
      setMessage("ส่งไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วกดส่งอีกครั้ง จะไม่เกิดออเดอร์ซ้ำ");
    }
    setSending(false);
  }

  return (
    <form onSubmit={submit} className="grid gap-8">
      <section aria-label="รายการที่สั่ง">
        <ItemTable items={quote.lines.filter((l) => l.available)} />
        <Totals itemsSatang={quote.itemsSatang} shippingSatang={null} />
      </section>
      <RecipientFields />
      <div className="absolute -left-[9999px]" aria-hidden>
        <label>เว็บไซต์<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      {change && <QuoteChanges {...change} />}
      {failure}
      {short.length > 0 && (
        <div role="alert" className="note note-warn">
          <p className="font-semibold">ยังส่งไม่ได้ เพราะของเหลือไม่พอ</p>
          <ul className="mt-1 list-disc pl-5">
            {short.map((l) => <li key={l.variantId}>{l.productName} ({l.variantName}) {l.max! > 0 ? `สั่งได้ไม่เกิน ${l.max}` : "ไม่พอสำหรับแบบนี้"}</li>)}
          </ul>
          <Link href="/cart" className="btn btn-quiet mt-3">กลับไปปรับจำนวน</Link>
        </div>
      )}
      {message && <p role="alert" className="note note-error">{message}</p>}
      <div>
        <button className="btn btn-main w-full text-lg" disabled={sending || !fresh || short.length > 0}>
          {sending ? "กำลังส่ง…" : change ? "ยืนยันยอดใหม่และส่งออเดอร์" : "ส่งออเดอร์ให้ร้าน"}
        </button>
        <p className="mt-3 text-soft">ยังไม่ต้องจ่ายเงินตอนนี้ ร้านจะติดต่อกลับเพื่อยืนยันยอดและค่าส่ง ร้านเก็บชื่อ เบอร์ และที่อยู่ไว้เพื่อจัดส่งและติดต่อเรื่องออเดอร์นี้</p>
      </div>
    </form>
  );
}
