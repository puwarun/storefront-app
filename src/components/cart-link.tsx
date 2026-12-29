"use client";

import { ShoppingCartSimpleIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { countPieces } from "@/cart/store";
import { useCart } from "@/cart/use-cart";

export function CartLink() {
  const count = countPieces(useCart() ?? []);
  return (
    <Link href="/cart" aria-label={`ตะกร้า ${count} ชิ้น`} className={`flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 font-bold ${count ? "raised bg-tag" : "border border-line"}`}>
      <ShoppingCartSimpleIcon size={22} weight="bold" aria-hidden />
      <span className="tabular-nums">{count}</span>
    </Link>
  );
}
