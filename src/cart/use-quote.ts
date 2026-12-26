"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { quoteAction } from "@/app/(store)/actions";
import type { Quote } from "@/services/orders";
import type { CartLine } from "./store";

/** Current names and prices from the server. Keeps the last answer on screen while a new one loads. */
export function useQuote(lines: CartLine[] | null, onAnswer?: (quote: Quote) => void) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answered, setAnswered] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const report = useEffectEvent((answer: Quote) => onAnswer?.(answer));
  const key = lines && JSON.stringify(lines);

  useEffect(() => {
    if (!key || key === "[]") return;
    let current = true;
    quoteAction(JSON.parse(key))
      .then((result) => {
        if (!current) return;
        setError(result.ok ? null : result.message);
        if (result.ok) {
          setQuote(result.data);
          report(result.data);
        }
        setAnswered(key);
      })
      .catch(() => current && setError("ติดต่อร้านไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง"));
    return () => { current = false; };
  }, [key, attempt]);

  return { quote, setQuote, error, fresh: answered === key, retry: () => setAttempt((n) => n + 1) };
}
