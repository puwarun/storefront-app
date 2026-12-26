"use client";

import { useAction } from "@/components/use-action";
import type { ProductStatus } from "@/services/catalog";
import { setStatusAction } from "../../../actions";

export function StatusButtons({ id, status }: { id: string; status: ProductStatus }) {
  const { run, busy, error } = useAction();
  const set = (next: ProductStatus) => () => run(() => setStatusAction({ id, status: next }));
  return (
    <>
      {status !== "published" && <button className="btn btn-main" disabled={busy} onClick={set("published")}>เผยแพร่</button>}
      {status === "published" && <button className="btn btn-quiet" disabled={busy} onClick={set("draft")}>ซ่อนจากหน้าร้าน</button>}
      {status !== "archived" && <button className="btn btn-quiet" disabled={busy} onClick={set("archived")}>เก็บสินค้า</button>}
      {error && <p role="alert" className="note note-error w-full">{error}</p>}
    </>
  );
}
