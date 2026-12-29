"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { addLine } from "@/cart/store";
import { updateCart } from "@/cart/use-cart";

const ADDED = "cart:added";

export function addToCart(variantId: string, quantity: number, name: string): void {
  updateCart((lines) => addLine(lines, variantId, quantity));
  window.dispatchEvent(new CustomEvent(ADDED, { detail: name }));
}

/** Says what happened after an add. The live region is always on the page, or screen readers miss the first one. */
export function CartNotice() {
  const [notice, setNotice] = useState<{ name: string; id: number } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const show = (event: Event) => {
      clearTimeout(timer);
      setNotice({ name: (event as CustomEvent<string>).detail, id: Date.now() });
      timer = setTimeout(() => setNotice(null), 4000);
    };
    window.addEventListener(ADDED, show);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(ADDED, show);
    };
  }, []);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex justify-center px-4">
      {notice && (
        <p key={notice.id} className="rise pointer-events-auto flex max-w-md items-center gap-4 rounded-xl bg-ink px-4 py-3 text-white shadow-[0_12px_32px_rgb(22_48_92/0.35)]">
          <span className="line-clamp-2">ใส่ตะกร้าแล้ว: {notice.name}</span>
          <Link href="/cart" className="shrink-0 font-semibold text-tag underline underline-offset-4">ดูตะกร้า</Link>
        </p>
      )}
    </div>
  );
}
