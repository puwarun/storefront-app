"use client";

import { ShoppingCartSimpleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { formatBaht } from "@/domain/money";
import type { PublicProduct } from "@/services/catalog";
import { addToCart } from "./cart-notice";
import { Photo } from "./photo";
import { Quantity } from "./quantity";

/** The product page. In the back office preview it looks the same but cannot sell. */
export function ProductView({ product, preview }: { product: PublicProduct; preview?: boolean }) {
  const { name, images, variants } = product;
  const [shown, setShown] = useState(0);
  const [variantId, setVariantId] = useState(variants.length === 1 ? variants[0]!.id : null);
  const [quantity, setQuantity] = useState(1);
  const chosen = variants.find((v) => v.id === variantId);
  const soldOut = variants.every((v) => !v.inStock);
  const prices = variants.filter((v) => v.inStock || soldOut).map((v) => v.priceSatang);
  const from = Math.min(...prices);
  const ranged = !chosen && prices.some((p) => p !== from);

  return (
    <article className="grid gap-8 md:grid-cols-2">
      <div>
        <Photo file={images[shown]?.file ?? null} alt={name} eager className="lifted aspect-square w-full rounded-2xl" />
        {images.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {images.map((image, i) => (
              <button key={image.file} type="button" aria-label={`ดูรูปที่ ${i + 1}`} aria-pressed={i === shown} onClick={() => setShown(i)}
                className="raised overflow-hidden rounded-lg border-2 border-transparent aria-pressed:border-ink">
                <Photo file={image.file} alt="" small className="size-16" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid content-start gap-5">
        <h1 className="break-words text-3xl font-bold">{name}</h1>
        <p className="text-2xl">
          <span className={`ticket ${soldOut ? "ticket-out" : ""}`}>{ranged && "เริ่มต้น "}{formatBaht(chosen?.priceSatang ?? from)}</span>
        </p>
        {variants.length > 1 && (
          <fieldset>
            <legend className="mb-2 font-semibold">เลือกแบบ</legend>
            <div className="grid gap-2">
              {variants.map((v) => (
                <label key={v.id} className="flex min-h-12 items-center gap-3 rounded-lg border border-[#7d8ca5] bg-white px-3 has-checked:border-ink has-checked:shadow-[0_4px_14px_rgb(22_48_92/0.14)] has-checked:ring-1 has-checked:ring-ink has-disabled:text-soft">
                  <input type="radio" name="variant" className="size-5 accent-ink" disabled={!v.inStock} checked={v.id === variantId} onChange={() => setVariantId(v.id)} />
                  <span className="min-w-0 flex-1 break-words">{v.name}</span>
                  <span className="font-semibold tabular-nums">{formatBaht(v.priceSatang)}</span>
                  {!v.inStock && <span className="text-chili">ของหมด</span>}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {soldOut ? (
          <p className="text-lg font-semibold text-chili">ของหมด</p>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Quantity value={quantity} onChange={setQuantity} />
            <button type="button" className="btn btn-main flex-1" disabled={preview || !chosen?.inStock}
              onClick={() => { addToCart(chosen!.id, quantity, name); setQuantity(1); }}>
              <ShoppingCartSimpleIcon size={20} aria-hidden />
              {chosen ? "ใส่ตะกร้า" : "เลือกแบบก่อน"}
            </button>
          </div>
        )}
        {product.description && <p className="max-w-prose whitespace-pre-line break-words border-t border-line pt-5">{product.description}</p>}
      </div>
    </article>
  );
}
