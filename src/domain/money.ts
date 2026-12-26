import { UserError } from "@/lib/errors";

/** 10 million baht. Keeps every price inside a PostgreSQL integer. */
export const MAX_SATANG = 1_000_000_000;

const thaiDigits = "๐๑๒๓๔๕๖๗๘๙";
export const toArabicDigits = (text: string) => text.replace(/[๐-๙]/g, (d) => String(thaiDigits.indexOf(d)));

export function formatBaht(satang: number): string {
  const baht = Math.floor(satang / 100).toLocaleString("en-US");
  const rest = satang % 100;
  return `฿${baht}${rest ? `.${String(rest).padStart(2, "0")}` : ""}`;
}

/** Works on the digits, never on a float, so 19.99 is exactly 1999. */
export function parseBaht(text: string): number {
  const match = /^฿?\s*(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(toArabicDigits(text).trim());
  const satang = match ? Number(match[1]!.replaceAll(",", "")) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : NaN;
  if (!(satang <= MAX_SATANG)) throw new UserError("BAD_PRICE", "ราคาต้องเป็นตัวเลข ทศนิยมไม่เกิน 2 ตำแหน่ง และไม่เกิน 10 ล้านบาท");
  return satang;
}
