import type { Metadata } from "next";
import { requireStaff } from "@/lib/request";
import { listCategories } from "@/services/catalog";
import { CategoryForm } from "./category-form";

export const metadata: Metadata = { title: "หมวดหมู่" };

export default async function CategoriesPage() {
  const { shopId } = await requireStaff();
  const categories = await listCategories(shopId);
  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-bold">หมวดหมู่</h1>
      <p className="mb-4 text-soft">เรียงตามที่ลูกค้าเห็น ลบหมวดแล้วสินค้ายังอยู่ แต่จะไม่มีหมวด</p>
      <CategoryForm categories={categories} />
    </div>
  );
}
