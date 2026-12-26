import { isUuid } from "@/lib/ids";

export type CartLine = { variantId: string; quantity: number };

const MAX = 99;
export const MAX_LINES = 100;

/** The browser's copy can be old, edited or broken. Whatever cannot be used is dropped. */
export function readCart(raw: string | null): CartLine[] {
  let data: unknown;
  try {
    data = JSON.parse(raw ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data.slice(0, MAX_LINES).reduce<CartLine[]>((lines, item: Partial<CartLine> | null) => {
    const { variantId, quantity } = item ?? {};
    const ok = typeof variantId === "string" && isUuid(variantId) && Number.isInteger(quantity) && quantity! >= 1 && quantity! <= MAX;
    return ok ? addLine(lines, variantId, quantity!) : lines;
  }, []);
}

export function addLine(lines: CartLine[], variantId: string, qty: number): CartLine[] {
  const existing = lines.find((l) => l.variantId === variantId);
  if (!existing) return [...lines, { variantId, quantity: Math.min(MAX, qty) }];
  return setQuantity(lines, variantId, existing.quantity + qty);
}

/** 0 removes the line. */
export function setQuantity(lines: CartLine[], variantId: string, quantity: number): CartLine[] {
  if (quantity < 1) return lines.filter((l) => l.variantId !== variantId);
  return lines.map((l) => (l.variantId === variantId ? { variantId, quantity: Math.min(MAX, quantity) } : l));
}

export const countPieces = (lines: CartLine[]) => lines.reduce((sum, l) => sum + l.quantity, 0);
