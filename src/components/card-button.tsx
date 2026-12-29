"use client";

import { ShoppingCartSimpleIcon } from "@phosphor-icons/react";
import { addToCart } from "./cart-notice";

export function CardButton({ variantId, name }: { variantId: string; name: string }) {
  return (
    <button type="button" aria-label={`ใส่ตะกร้า ${name}`} onClick={() => addToCart(variantId, 1, name)}
      className="btn btn-main w-full px-2">
      <ShoppingCartSimpleIcon size={20} aria-hidden />
      ใส่ตะกร้า
    </button>
  );
}
