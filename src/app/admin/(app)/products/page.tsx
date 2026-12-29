import type { Metadata } from "next";
import Link from "next/link";
import { Photo } from "@/components/photo";
import { formatBaht } from "@/domain/money";
import { requireStaff } from "@/lib/request";
import { listStaffProducts } from "@/services/catalog";
import { STATUS } from "./status";
import { StockSwitch } from "./stock-switch";

export const metadata: Metadata = { title: "สินค้า" };

export default async function ProductsPage() {
  const { shopId } = await requireStaff();
  const products = await listStaffProducts(shopId);
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">สินค้า</h1>
        <Link href="/admin/products/new" className="btn btn-main">เพิ่มสินค้า</Link>
      </div>
      {products.length === 0 && <p className="py-12 text-lg">ยังไม่มีสินค้า เริ่มจากกดเพิ่มสินค้า</p>}
      <ul className="mt-4 divide-y divide-line border-y border-line empty:border-0">
        {products.map((p) => (
          <li key={p.id} className="flex gap-4 py-4">
            <Photo file={p.images[0]?.file ?? null} alt="" small className="size-16 shrink-0 rounded-sm" />
            <div className="min-w-0 flex-1">
              <p className="break-words"><Link href={`/admin/products/${p.id}`} className="link font-semibold">{p.name}</Link> <span className="text-soft">{STATUS[p.status]}</span></p>
              <ul className="mt-1">
                {p.variants.map((v) => (
                  <li key={v.id} className="flex min-h-11 items-center gap-3">
                    <span className="min-w-0 flex-1 break-words">{v.name}, {formatBaht(v.priceSatang)}</span>
                    {v.stockSku === null ? (
                      <StockSwitch variantId={v.id} inStock={v.inStock} label={`มีของ ${p.name} ${v.name}`} />
                    ) : (
                      <span className="text-right">
                        <span className={`font-semibold ${v.inStock ? "text-leaf" : "text-chili"}`}>{v.inStock ? "มีของ" : "ของหมด"}</span> <span className="text-soft">ตาม stock-app</span>
                        {v.stockError && <span className="block text-chili">{v.stockError}</span>}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
