/** One cart line of a product linked to stock-app: `size` base units each, out of the `left` that all lines of `item` share. */
export type StockLine = { variantId: string; quantity: number; item: string; size: number; left: number };

const TINY = 1e-6; // stock-app keeps six decimals, and 3 × 0.1 must not count as more than 0.3

/** For each line that is part of too large an order: the most that fits while the other lines stay as they are. */
export function overLimits(lines: StockLine[]): Map<string, number> {
  const need = new Map<string, number>();
  for (const l of lines) need.set(l.item, (need.get(l.item) ?? 0) + l.quantity * l.size);
  return new Map(
    lines.flatMap((l) => {
      const total = need.get(l.item)!;
      if (total <= l.left + TINY) return [];
      const others = total - l.quantity * l.size;
      return [[l.variantId, Math.max(0, Math.floor((l.left - others) / l.size + TINY))] as const];
    }),
  );
}
