import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductView } from "@/components/product-view";
import { isUuid } from "@/lib/ids";
import { requireStaff } from "@/lib/request";
import { getStaffProduct, toPublic } from "@/services/catalog";

export const metadata: Metadata = { title: "ดูตัวอย่าง" };

export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { shopId } = await requireStaff();
  const { id } = await params;
  const product = isUuid(id) ? await getStaffProduct(shopId, id) : null;
  if (!product) notFound();
  return (
    <>
      <p className="note note-warn mb-6">ตัวอย่างหน้าสินค้า ลูกค้ายังไม่เห็นหน้านี้ <Link className="link font-semibold" href={`/admin/products/${id}`}>กลับไปแก้</Link></p>
      <ProductView product={toPublic(product)} preview />
    </>
  );
}
