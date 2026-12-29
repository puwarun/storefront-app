import type { Metadata } from "next";
import { stockFromEnv } from "@/lib/stock-client";
import { requireStaff } from "@/lib/request";
import { listCategories } from "@/services/catalog";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "เพิ่มสินค้า" };

export default async function NewProductPage() {
  const { shopId } = await requireStaff();
  return (
    <div className="max-w-3xl">
      <h1 className="mb-6 text-2xl font-bold">เพิ่มสินค้า</h1>
      <ProductForm linkable={stockFromEnv() !== null} categories={await listCategories(shopId)} />
      <p className="mt-4 text-soft">บันทึกก่อน แล้วใส่รูปได้ในหน้าถัดไป ลูกค้ายังไม่เห็นจนกว่าจะกดเผยแพร่</p>
    </div>
  );
}
