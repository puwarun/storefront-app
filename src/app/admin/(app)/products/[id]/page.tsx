import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/ids";
import { stockFromEnv } from "@/lib/stock-client";
import { requireStaff } from "@/lib/request";
import { getStaffProduct, listCategories } from "@/services/catalog";
import { ProductForm } from "../product-form";
import { STATUS } from "../status";
import { Images } from "./images";
import { StatusButtons } from "./status-buttons";

export const metadata: Metadata = { title: "แก้สินค้า" };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { shopId } = await requireStaff();
  const { id } = await params;
  const product = isUuid(id) ? await getStaffProduct(shopId, id) : null;
  if (!product) notFound();
  return (
    <div className="max-w-3xl">
      <Link href="/admin/products" className="link">สินค้าทั้งหมด</Link>
      <h1 className="mt-2 break-words text-2xl font-bold">{product.name}</h1>
      <div className="my-4 flex flex-wrap items-center gap-3">
        <span className="font-semibold">{STATUS[product.status]}</span>
        <StatusButtons id={id} status={product.status} />
        <Link href={product.status === "published" ? `/p/${product.slug}` : `/admin/products/${id}/preview`} className="btn btn-quiet">
          {product.status === "published" ? "ดูหน้าร้าน" : "ดูตัวอย่าง"}
        </Link>
      </div>
      {product.status === "published" && <p className="mb-6 text-soft">สินค้านี้ขายอยู่ การแก้มีผลกับหน้าร้านทันที</p>}
      <Images productId={id} images={product.images} />
      <ProductForm linkable={stockFromEnv() !== null} product={product} categories={await listCategories(shopId)} />
    </div>
  );
}
