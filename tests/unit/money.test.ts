import { expect, test } from "vitest";
import { formatBaht, parseBaht } from "@/domain/money";

test("formatBaht แสดงสตางค์เฉพาะเมื่อมี", () => {
  expect([12000, 12050, 125000, 5, 0].map(formatBaht)).toEqual(["฿120", "฿120.50", "฿1,250", "฿0.05", "฿0"]);
});

test("parseBaht อ่านราคาที่คนพิมพ์", () => {
  expect(["1,250.5", " 120 ", "0", "฿19.99", "๑๒๐"].map(parseBaht)).toEqual([125050, 12000, 0, 1999, 12000]);
});

test("parseBaht ปฏิเสธค่าที่กำกวมหรือเกินขอบเขต", () => {
  for (const bad of ["1.234", "", "abc", "-5", "1.", "1,2", "1e3", "10000001"]) expect(() => parseBaht(bad), bad).toThrow(/ราคา/);
});
