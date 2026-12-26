import { UserError } from "@/lib/errors";
import { toArabicDigits } from "./money";

/** One stored form, so the shop can search by phone however the customer typed it. */
export function normalizePhone(text: string): string {
  const digits = toArabicDigits(text).replace(/[\s().-]/g, "").replace(/^(?:\+66|66(?=\d{8,10}$))0?/, "0");
  if (!/^0\d{8,9}$/.test(digits)) throw new UserError("BAD_PHONE", "เบอร์โทรไม่ถูกต้อง ใส่เบอร์ไทย เช่น 081-234-5678");
  return digits;
}
