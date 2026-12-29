import { expect, test } from "vitest";
import { overLimits } from "@/domain/stock-limits";

const line = (variantId: string, quantity: number, size: number, left: number, item = "A") => ({ variantId, quantity, item, size, left });
const over = (...lines: ReturnType<typeof line>[]) => Object.fromEntries(overLimits(lines));

test("พอดีหรือน้อยกว่าที่มี ไม่มีข้อจำกัด", () => expect(over(line("x", 2, 1, 2), line("y", 5, 1, 9, "B"))).toEqual({}));
test("เกินที่มีบอกจำนวนสูงสุด เฉพาะสินค้านั้น", () => expect(over(line("x", 3, 1, 2), line("y", 5, 1, 9, "B"))).toEqual({ x: 2 }));
test("ลังกับขวดนับรวมกัน แต่ละแบบบอกว่าสั่งได้เท่าไรถ้าอีกแบบคงเดิม", () => {
  expect(over(line("box", 1, 12, 22), line("one", 10, 1, 22))).toEqual({});
  expect(over(line("box", 1, 12, 18), line("one", 10, 1, 18))).toEqual({ box: 0, one: 6 });
});
test("ขายเป็นเศษของหน่วยฐานไม่เพี้ยนจากทศนิยม", () => {
  expect(over(line("x", 3, 0.1, 0.3))).toEqual({});
  expect(over(line("x", 4, 0.1, 0.3))).toEqual({ x: 3 });
});
