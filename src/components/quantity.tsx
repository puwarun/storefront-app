"use client";

import { MinusIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";

/** With `onRemove`, the minus button at 1 removes the line. */
export function Quantity({ value, onChange, onRemove, of = "" }: { value: number; onChange: (n: number) => void; onRemove?: () => void; of?: string }) {
  const suffix = of && ` ${of}`;
  const button = "flex size-11 items-center justify-center hover:bg-tile disabled:opacity-40";
  return (
    <div className="inline-flex items-center rounded-md border border-ink">
      {value <= 1 && onRemove ? (
        <button type="button" className={button} aria-label={`เอาออก${suffix}`} onClick={onRemove}><TrashIcon size={18} /></button>
      ) : (
        <button type="button" className={button} aria-label={`ลดจำนวน${suffix}`} disabled={value <= 1} onClick={() => onChange(value - 1)}><MinusIcon size={18} /></button>
      )}
      <output className="w-8 text-center font-semibold tabular-nums" aria-label={`จำนวน${suffix}`}>{value}</output>
      <button type="button" className={button} aria-label={`เพิ่มจำนวน${suffix}`} disabled={value >= 99} onClick={() => onChange(value + 1)}><PlusIcon size={18} /></button>
    </div>
  );
}
