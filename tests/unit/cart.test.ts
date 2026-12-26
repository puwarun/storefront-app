import { expect, test } from "vitest";
import { cartLines } from "@/lib/schemas";
import { addLine, countPieces, readCart, setQuantity } from "@/cart/store";

const a = "00000000-0000-4000-8000-00000000000a";
const b = "00000000-0000-4000-8000-00000000000b";

test('readCart("{เสีย") ได้ [] และ addLine 98+5 ได้ 99', () => {
  expect(readCart("{เสีย")).toEqual([]);
  expect(addLine([{ variantId: a, quantity: 98 }], a, 5)).toEqual([{ variantId: a, quantity: 99 }]);
});

test("readCart ทิ้งเฉพาะบรรทัดที่ใช้ไม่ได้", () => {
  for (const raw of [null, "", "null", "5", "{}", '"x"']) expect(readCart(raw)).toEqual([]);
  const good = { variantId: a, quantity: 2 };
  const bad = [null, 7, { variantId: "x", quantity: 1 }, { variantId: b, quantity: 0 }, { variantId: b, quantity: 1.5 }, { variantId: b, quantity: "3" }, { variantId: b, quantity: 100 }];
  expect(readCart(JSON.stringify([good, ...bad, { ...good, extra: 1 }]))).toEqual([{ variantId: a, quantity: 4 }]);
});

test("setQuantity เปลี่ยนจำนวนโดยคงลำดับ และ 0 คือเอาออก", () => {
  const lines = [{ variantId: a, quantity: 1 }, { variantId: b, quantity: 1 }];
  expect(setQuantity(lines, a, 5)).toEqual([{ variantId: a, quantity: 5 }, { variantId: b, quantity: 1 }]);
  expect(setQuantity(lines, a, 0)).toEqual([{ variantId: b, quantity: 1 }]);
  expect(countPieces(lines)).toBe(2);
});

test("ทุกอย่างที่ readCart ยอมรับ server ต้องยอมรับด้วย", () => {
  const id = (n: number) => `ffffffff-ffff-ffff-ffff-${String(n).padStart(12, "0")}`;
  const raw = JSON.stringify(Array.from({ length: 101 }, (_, n) => ({ variantId: id(n), quantity: 1 })));
  expect(cartLines.safeParse(readCart(raw)).success).toBe(true);
  expect(readCart(raw)).toHaveLength(100);
});
