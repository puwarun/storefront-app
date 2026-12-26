"use client";

import { useMemo, useSyncExternalStore } from "react";
import { readCart, type CartLine } from "./store";

const KEY = "cart";
const CHANGED = "cart:changed";
// Used only when the browser refuses storage, so shopping still works until the page closes.
let fallback: string | null = null;

function read(): string | null {
  try {
    return localStorage.getItem(KEY) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Always starts from what is stored now, so another tab's additions are never overwritten. */
export function updateCart(change: (lines: CartLine[]) => CartLine[]): void {
  const next = JSON.stringify(change(readCart(read())));
  try {
    localStorage.setItem(KEY, next);
    fallback = null;
  } catch {
    fallback = next;
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(notify: () => void) {
  // "storage" fires in the other tabs, CHANGED in this one.
  window.addEventListener("storage", notify);
  window.addEventListener(CHANGED, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(CHANGED, notify);
  };
}

/** Null until the browser's cart is known: the server cannot see it. */
export function useCart(): CartLine[] | null {
  const raw = useSyncExternalStore(subscribe, () => read() ?? "[]", () => null);
  return useMemo(() => (raw === null ? null : readCart(raw)), [raw]);
}
