import type { Metadata } from "next";
import Link from "next/link";
import { mailerFromEnv } from "@/lib/mailer";
import { requireStaff } from "@/lib/request";
import { getShop } from "@/services/shop";
import { LogoutButton, NavLink } from "./nav";

export const metadata: Metadata = { title: { default: "หลังร้าน", template: "%s | หลังร้าน" } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireStaff();
  const shop = await getShop();
  return (
    <div className="min-h-dvh">
      <header className="border-b-4 border-tag bg-ink text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 px-4 pt-2">
          <Link href="/" className="min-w-0 flex-1 truncate font-bold">{shop.name}</Link>
          <LogoutButton />
          <nav aria-label="หลังร้าน" className="-mx-4 flex w-screen overflow-x-auto px-3 sm:w-auto">
            <NavLink href="/admin/orders">ออเดอร์</NavLink>
            <NavLink href="/admin/products">สินค้า</NavLink>
            <NavLink href="/admin/categories">หมวดหมู่</NavLink>
            <NavLink href="/admin/settings">ตั้งค่าร้าน</NavLink>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        {!mailerFromEnv() && (
          <p className="note note-warn mb-6">ยังไม่ได้เปิดแจ้งเตือนทางอีเมล ต้องเปิดหน้านี้ดูออเดอร์เอง วิธีเปิดอยู่ใน README</p>
        )}
        {children}
      </main>
    </div>
  );
}
