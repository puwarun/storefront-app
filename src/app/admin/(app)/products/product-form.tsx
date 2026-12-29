"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Message } from "@/components/message";
import { useAction } from "@/components/use-action";
import { parseBaht } from "@/domain/money";
import type { Category, StaffProduct, StaffVariant } from "@/services/catalog";
import { saveProductAction } from "../../actions";

type Row = { key: string; id?: string; name: string; sku: string; price: string; inStock: boolean; stockSku: string; stockUnit: string };
let rowKey = 0;
const toRows = (variants: StaffVariant[]): Row[] =>
  variants.map((v) => ({ key: v.id, id: v.id, name: v.name, sku: v.sku, price: String(v.priceSatang / 100), inStock: v.inStock, stockSku: v.stockSku ?? "", stockUnit: v.stockUnit ?? "" }));
const blank = (): Row => ({ key: `new-${++rowKey}`, name: "", sku: "", price: "", inStock: true, stockSku: "", stockUnit: "" });

export function ProductForm({ product, categories, linkable }: { product?: StaffProduct; categories: Category[]; linkable: boolean }) {
  const router = useRouter();
  const { run, busy, error, saved, setError } = useAction();
  const [rows, setRows] = useState<Row[]>(() => (product ? toRows(product.variants) : [{ ...blank(), key: "first" }]));
  const patch = (key: string, set: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...set } : r)));

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const variants = rows.map(({ id, name, sku, price, inStock, stockSku, stockUnit }) => ({ id, name, sku, priceSatang: parseBaht(price), inStock, stockSku, stockUnit }));
      run(
        () => saveProductAction({ id: product?.id, name: form.get("name"), description: form.get("description"), categoryId: form.get("categoryId") || null, variants }),
        // The answer carries the new ids, so saving again changes these rows instead of adding them twice.
        (result) => (product ? setRows(toRows(result.variants)) : router.push(`/admin/products/${result.id}`)),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-5">
      <label className="grid gap-1 font-semibold">ชื่อสินค้า<input className="field font-normal" name="name" required maxLength={200} defaultValue={product?.name} /></label>
      <label className="grid gap-1 font-semibold">รายละเอียด<textarea className="field font-normal" name="description" rows={5} maxLength={5000} defaultValue={product?.description} /></label>
      <label className="grid gap-1 font-semibold">
        หมวดหมู่
        <select className="field font-normal" name="categoryId" defaultValue={product?.categoryId ?? ""}>
          <option value="">ไม่มีหมวดหมู่</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <fieldset>
        <legend className="font-bold">แบบและราคา</legend>
        <p className="text-soft">ถ้ามีแบบเดียว ลูกค้าจะไม่เห็นตัวเลือก ลบแบบที่เคยมีคนสั่งแล้วจะเป็นเลิกขาย และใช้ SKU เดิมซ้ำไม่ได้</p>
        {linkable && <p className="text-soft">ถ้าจับคู่กับ stock-app ระบบจะตัดของเมื่อกดรับเรื่อง และขึ้นของหมดให้เอง เว้นว่างถ้าไม่ใช้</p>}
        <ul className="mt-3 grid gap-4">
          {rows.map((r) => (
            <li key={r.key} className="grid grid-cols-2 items-end gap-3 border-t border-line pt-4 sm:grid-cols-[2fr_1.5fr_1fr_auto_auto]">
              <label className="grid gap-1 font-semibold">ชื่อแบบ<input className="field font-normal" required maxLength={100} placeholder="เช่น ขวด" value={r.name} onChange={(e) => patch(r.key, { name: e.target.value })} /></label>
              <label className="grid gap-1 font-semibold">SKU<input className="field font-normal" required maxLength={60} value={r.sku} onChange={(e) => patch(r.key, { sku: e.target.value })} /></label>
              <label className="grid gap-1 font-semibold">ราคา (บาท)<input className="field font-normal" required inputMode="decimal" value={r.price} onChange={(e) => patch(r.key, { price: e.target.value })} /></label>
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-ink" disabled={r.stockSku.trim() !== ""} checked={r.inStock} onChange={(e) => patch(r.key, { inStock: e.target.checked })} />มีของ</label>
              <button type="button" className="link min-h-11 text-chili" disabled={rows.length === 1} aria-label={`ลบแบบ ${r.name}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>ลบ</button>
              {(linkable || r.stockSku) && (
                <div className="col-span-full grid grid-cols-2 gap-3 sm:max-w-md">
                  <label className="grid gap-1 font-semibold">SKU ใน stock-app<input className="field font-normal" maxLength={60} value={r.stockSku} onChange={(e) => patch(r.key, { stockSku: e.target.value })} /></label>
                  <label className="grid gap-1 font-semibold">หน่วยที่ตัด<input className="field font-normal" maxLength={60} placeholder="เช่น ขวด" value={r.stockUnit} onChange={(e) => patch(r.key, { stockUnit: e.target.value })} /></label>
                </div>
              )}
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-quiet mt-4" onClick={() => setRows((all) => [...all, blank()])}>เพิ่มแบบ</button>
      </fieldset>
      <Message error={error} saved={saved} />
      <button className="btn btn-main justify-self-start" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึกสินค้า"}</button>
    </form>
  );
}
