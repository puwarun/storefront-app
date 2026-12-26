"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { CustomerOrder } from "@/services/orders";
import { cancelOrderAction } from "../../../actions";
import { OrderEditor } from "./order-editor";

export function CustomerActions({ order, token, children }: { order: CustomerOrder; token: string; children: React.ReactNode }) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "edit" | "cancel">("view");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  /** Shows the shop's latest version. The message explains why it changed. */
  const refresh = (text: string | null = null) => {
    setMode("view");
    setMessage(text);
    router.refresh();
  };
  const cancel = () =>
    startTransition(async () => {
      try {
        const result = await cancelOrderAction({ orderId: order.id, token, version: order.version });
        refresh(result.ok ? null : result.message);
      } catch {
        setMessage("ยกเลิกไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
      }
    });

  if (mode === "edit" && order.status === "new") return <OrderEditor order={order} token={token} onDone={refresh} />;
  return (
    <>
      {message && <p role="alert" className="note note-error mb-4">{message}</p>}
      {children}
      {order.status === "new" && mode === "view" && (
        <div className="mt-6 flex flex-wrap gap-3">
          <button className="btn btn-main" onClick={() => { setMessage(null); setMode("edit"); }}>แก้ออเดอร์</button>
          <button className="btn btn-danger" onClick={() => setMode("cancel")}>ยกเลิกออเดอร์</button>
        </div>
      )}
      {order.status === "new" && mode === "cancel" && (
        <div className="note note-error mt-6">
          <p className="font-semibold">ยกเลิกออเดอร์ {order.number} ใช่ไหม ยกเลิกแล้วเปิดกลับมาไม่ได้</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button className="btn btn-danger" disabled={busy} onClick={cancel}>ยืนยันยกเลิก</button>
            <button className="btn btn-quiet" disabled={busy} onClick={() => setMode("view")}>ไม่ยกเลิก</button>
          </div>
        </div>
      )}
    </>
  );
}

export function CopyLink() {
  const [text, setText] = useState("คัดลอกลิงก์");
  const copy = () =>
    navigator.clipboard.writeText(location.href).then(() => setText("คัดลอกแล้ว"), () => setText("คัดลอกไม่ได้ ใช้ลิงก์จากแถบที่อยู่แทน"));
  return <button className="btn btn-quiet mt-3" onClick={copy}><span aria-live="polite">{text}</span></button>;
}
