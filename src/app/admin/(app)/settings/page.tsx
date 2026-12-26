import type { Metadata } from "next";
import { requireStaff } from "@/lib/request";
import { getShop } from "@/services/shop";
import { ShopForm } from "./shop-form";

export const metadata: Metadata = { title: "ตั้งค่าร้าน" };

export default async function SettingsPage() {
  await requireStaff();
  const { name, phone, lineId, afterOrderText, logoImage } = await getShop();
  return (
    <div className="max-w-xl">
      <h1 className="mb-4 text-2xl font-bold">ตั้งค่าร้าน</h1>
      <ShopForm shop={{ name, phone, lineId, afterOrderText, logoImage }} />
    </div>
  );
}
