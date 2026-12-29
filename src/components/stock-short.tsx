/** Shown on a line that asks for more than the shop has. */
export function StockShort({ max, of, onFix }: { max: number; of: string; onFix: (quantity: number) => void }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
      <p className="font-semibold text-chili">{max > 0 ? `ของเหลือไม่พอ สั่งได้ไม่เกิน ${max}` : "ของเหลือไม่พอสำหรับแบบนี้"}</p>
      <button type="button" className="btn btn-quiet" aria-label={max > 0 ? `ลด ${of} เหลือ ${max}` : `เอา ${of} ออก`} onClick={() => onFix(max)}>{max > 0 ? `ลดเหลือ ${max}` : "เอาออก"}</button>
    </div>
  );
}
