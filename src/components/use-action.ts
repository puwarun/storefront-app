"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/action";

/** Runs one server action at a time, keeps its message, and reloads the page's data afterwards. */
export function useAction() {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function run<T>(call: () => Promise<ActionResult<T>>, onOk?: (data: T) => void): void {
    setError(null);
    setSaved(false);
    startTransition(async () => {
      try {
        const result = await call();
        // A redirecting action has no result: the browser is already leaving.
        if (!result) return;
        if (result.ok) {
          setSaved(true);
          onOk?.(result.data);
        } else setError(result.message);
        // After a failure too: the usual reason is that something changed under us.
        router.refresh();
      } catch {
        setError("ทำรายการไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
      }
    });
  }
  return { run, busy, error, saved, setError };
}
