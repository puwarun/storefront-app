"use client";

import { Message } from "@/components/message";
import { Photo } from "@/components/photo";
import { useAction } from "@/components/use-action";
import { removeLogoAction, saveShopAction, setLogoAction } from "../../actions";

type Shop = { name: string; phone: string; lineId: string; afterOrderText: string; logoImage: string | null };

export function ShopForm({ shop }: { shop: Shop }) {
  const form = useAction();
  const logo = useAction();
  return (
    <div className="grid gap-8">
      <form className="grid gap-4" onSubmit={(event) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget));
        form.run(() => saveShopAction(data));
      }}>
        <label className="grid gap-1 font-semibold">ชื่อร้าน<input className="field font-normal" name="name" required maxLength={100} defaultValue={shop.name} /></label>
        <label className="grid gap-1 font-semibold">เบอร์ติดต่อ<input className="field font-normal" name="phone" type="tel" maxLength={40} defaultValue={shop.phone} /></label>
        <label className="grid gap-1 font-semibold">LINE ID<input className="field font-normal" name="lineId" maxLength={60} defaultValue={shop.lineId} /></label>
        <label className="grid gap-1 font-semibold">ข้อความหลังสั่งซื้อ<textarea className="field font-normal" name="afterOrderText" rows={3} maxLength={1000} placeholder="เช่น ร้านโทรกลับภายใน 1 วันทำการ" defaultValue={shop.afterOrderText} /></label>
        <Message error={form.error} saved={form.saved} />
        <button className="btn btn-main justify-self-start" disabled={form.busy}>บันทึกข้อมูลร้าน</button>
      </form>
      <section className="grid gap-3 border-t border-line pt-6">
        <h2 className="font-bold">โลโก้</h2>
        {shop.logoImage && (
          <div className="flex items-center gap-4">
            <Photo file={shop.logoImage} alt="โลโก้ปัจจุบัน" small className="size-20 rounded-sm" />
            <button className="btn btn-danger" disabled={logo.busy} onClick={() => logo.run(() => removeLogoAction(undefined))}>เอาโลโก้ออก</button>
          </div>
        )}
        <label className="grid gap-1 font-semibold">
          เลือกโลโก้ใหม่
          <input type="file" accept="image/jpeg,image/png,image/webp" className="field font-normal" disabled={logo.busy} onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            const data = new FormData();
            data.set("file", file);
            logo.run(() => setLogoAction(data));
          }} />
        </label>
        <Message error={logo.error} />
      </section>
    </div>
  );
}
