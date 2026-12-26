"use client";

import { useState } from "react";
import { Message } from "@/components/message";
import { Photo } from "@/components/photo";
import { useAction } from "@/components/use-action";
import type { ActionResult } from "@/lib/action";
import type { Image } from "@/services/catalog";
import { addImageAction, removeImageAction, reorderImagesAction } from "../../../actions";

export function Images({ productId, images }: { productId: string; images: Image[] }) {
  const { run, busy, error } = useAction();
  const [removing, setRemoving] = useState<string | null>(null);

  // One request per photo keeps each under the size limit, and one bad file does not lose the others.
  async function upload(files: File[]): Promise<ActionResult<void>> {
    const failed: string[] = [];
    for (const file of files) {
      const form = new FormData();
      form.set("productId", productId);
      form.set("file", file);
      const result = file.size > 10 * 1024 * 1024 ? { ok: false as const, message: "รูปต้องมีขนาดไม่เกิน 10 MB" } : await addImageAction(form);
      if (!result.ok) failed.push(`${file.name}: ${result.message}`);
    }
    return failed.length ? { ok: false, message: failed.join(" / ") } : { ok: true, data: undefined };
  }
  const moveUp = (i: number) => {
    const ids = images.map((image) => image.id);
    [ids[i - 1], ids[i]] = [ids[i]!, ids[i - 1]!];
    run(() => reorderImagesAction({ productId, ids }));
  };

  return (
    <section className="mb-8">
      <h2 className="font-bold">รูปสินค้า</h2>
      <p className="text-soft">รูปแรกเป็นรูปบนหน้ารวม ใส่ได้ 10 รูป รูปละไม่เกิน 10 MB</p>
      {images.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {images.map((image, i) => (
            <li key={image.id}>
              <Photo file={image.file} alt={`รูปที่ ${i + 1}`} small className="aspect-square w-full rounded-sm" />
              <div className="mt-1 flex flex-wrap justify-between gap-x-2">
                {i > 0 && <button className="link min-h-9" disabled={busy} onClick={() => moveUp(i)}>เลื่อนขึ้น</button>}
                {removing === image.id ? (
                  <button className="min-h-9 font-semibold text-chili underline" disabled={busy} onClick={() => run(() => removeImageAction(image.id))}>ยืนยันลบ</button>
                ) : (
                  <button className="link min-h-9 text-chili" disabled={busy} aria-label={`ลบรูปที่ ${i + 1}`} onClick={() => setRemoving(image.id)}>ลบ</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <label className="mt-3 grid gap-1 font-semibold">
        เพิ่มรูป
        <input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={busy}
          className="field font-normal file:mr-3 file:rounded-sm file:border-0 file:bg-tile file:px-3 file:py-1 file:font-semibold"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = "";
            if (files.length) run(() => upload(files));
          }} />
      </label>
      {busy && <p role="status" className="mt-2 text-soft">กำลังบันทึกรูป…</p>}
      <div className="mt-2"><Message error={error} /></div>
    </section>
  );
}
