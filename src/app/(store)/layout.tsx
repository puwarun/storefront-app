import type { Metadata } from "next";
import Link from "next/link";
import { CartLink } from "@/components/cart-link";
import { CartNotice } from "@/components/cart-notice";
import { Photo } from "@/components/photo";
import { getShop } from "@/services/shop";

export async function generateMetadata(): Promise<Metadata> {
  const { name } = await getShop();
  return { title: { default: name, template: `%s | ${name}` } };
}

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const shop = await getShop();
  return (
    <div className="daylight flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:p-3">ข้ามไปเนื้อหา</a>
      <header className="sticky top-0 z-20 bg-white shadow-[0_1px_0_rgb(22_48_92/0.06),0_6px_20px_rgb(22_48_92/0.07)]">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-2">
          <Link href="/" className="flex min-w-0 flex-1 items-center gap-3 text-xl font-bold">
            {shop.logoImage && <Photo file={shop.logoImage} alt="" small eager className="size-10 shrink-0 rounded-sm" />}
            <span className="truncate">{shop.name}</span>
          </Link>
          <CartLink />
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:py-10">{children}</main>
      <footer className="mt-12 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-x-6 gap-y-1 px-4 py-6 text-soft">
          <Contact phone={shop.phone} lineId={shop.lineId} />
        </div>
      </footer>
      <CartNotice />
    </div>
  );
}

function Contact({ phone, lineId }: { phone: string; lineId: string }) {
  if (!phone && !lineId) return <p>สอบถามได้ที่ร้าน</p>;
  return (
    <>
      <p>ติดต่อร้าน</p>
      {phone && <p>โทร <a className="link" href={`tel:${phone}`}>{phone}</a></p>}
      {lineId && <p>LINE {lineId}</p>}
    </>
  );
}
