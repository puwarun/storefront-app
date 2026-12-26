import { UserError } from "@/lib/errors";
import { toArabicDigits } from "./money";

/** One stored form, so the shop can search by phone however the customer typed it. */
export function normalizePhone(text: string): string {
  const digits = toArabicDigits(text).replace(/[\s().-]/g, "").replace(/^(?:\+66|66(?=\d{8,10}$))0?/, "0");
  // Landlines have 9 digits, mobiles 10. A mobile with one missing must not pass as a landline.
  if (!/^0(?:[2-57]\d{7}|[689]\d{8})$/.test(digits)) throw new UserError("BAD_PHONE", "เบอร์โทรไม่ถูกต้อง ใส่เบอร์ไทย เช่น 081-234-5678");
  return digits;
}
