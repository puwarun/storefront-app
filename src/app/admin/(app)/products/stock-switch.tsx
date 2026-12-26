"use client";

import { useAction } from "@/components/use-action";
import { setInStockAction } from "../../actions";

export function StockSwitch({ variantId, inStock, label }: { variantId: string; inStock: boolean; label: string }) {
  const { run, busy, error } = useAction();
  return (
    <span className="flex items-center gap-2">
      {error && <span role="alert" className="text-chili">{error}</span>}
      <button type="button" role="switch" aria-checked={inStock} aria-label={label} disabled={busy} onClick={() => run(() => setInStockAction({ variantId, inStock: !inStock }))}
        className={`min-h-9 w-24 rounded-md border font-semibold ${inStock ? "border-leaf text-leaf" : "border-chili bg-chili text-white"}`}>
        {inStock ? "มีของ" : "ของหมด"}
      </button>
    </span>
  );
}
