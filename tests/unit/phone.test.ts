import { expect, test } from "vitest";
import { normalizePhone } from "@/domain/phone";

test("รับ 081-234-5678, +66812345678, ๐๘๑๒๓๔๕๖๗๘ เป็น 0812345678 และปฏิเสธ 12345", () => {
  for (const text of ["081-234-5678", "+66812345678", "๐๘๑๒๓๔๕๖๗๘", " 081 234 5678 ", "66812345678", "(081) 234.5678", "+66 (0)81 234 5678"]) {
    expect(normalizePhone(text), text).toBe("0812345678");
  }
  expect(normalizePhone("02-123-4567")).toBe("021234567");
  // A mobile number with a digit missing, and a landline with one too many.
  for (const bad of ["081-234-567", "0212345678", "12345", "", "abc", "08123456789", "+1 415 555 0100", "1812345678"]) expect(() => normalizePhone(bad), bad).toThrow(/เบอร์/);
});
