"use client";

import { ShoppingCartSimpleIcon } from "@phosphor-icons/react";
import { addToCart } from "./cart-notice";

export function CardButton({ variantId, name }: { variantId: string; name: string }) {
  return (
    <button type="button" aria-label={`ใส่ตะกร้า ${name}`} onClick={() => addToCart(variantId, 1, name)}
      className="flex size-12 items-center justify-center rounded-md bg-ink text-white hover:bg-[#0f2344] active:scale-95">
      <ShoppingCartSimpleIcon size={24} aria-hidden />
    </button>
  );
}
