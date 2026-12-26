import { beforeEach, expect, test } from "vitest";
import { withTx } from "@/db/client";
import { orderItems, orders, variants } from "@/db/schema";
import { resetDb, seedProduct, seedShop } from "./helpers";

beforeEach(resetDb);

const constraint = (name: string) => expect.objectContaining({ cause: expect.objectContaining({ constraint: name }) });

test("แบบสินค้าของร้าน A ชี้ไปสินค้าของร้าน B ไม่ได้", async () => {
  const a = await seedShop("a");
  const b = await seedShop("b");
  const { productId } = await seedProduct(b.shopId);
  await expect(
    withTx((tx) => tx.insert(variants).values({ shopId: a.shopId, productId, name: "x", sku: "X", priceSatang: 1, position: 0 })),
  ).rejects.toEqual(constraint("variants_product_fk"));
});

test("SKU ซ้ำในร้านเดียวไม่ได้ แต่ต่างร้านได้", async () => {
  const a = await seedShop("a");
  const b = await seedShop("b");
  const same = { variants: [{ name: "ขวด", sku: "SAME", priceSatang: 100 }] };
  await seedProduct(a.shopId, same);
  await seedProduct(b.shopId, same);
  await expect(seedProduct(a.shopId, same)).rejects.toEqual(constraint("variants_shop_id_sku"));
});

test("จำนวน 0 และ 100 ถูก CHECK ปฏิเสธ", async () => {
  const { shopId } = await seedShop();
  const { variantIds } = await seedProduct(shopId);
  const [order] = await withTx((tx) =>
    tx.insert(orders)
      .values({ shopId, number: "N1", idempotencyKey: "k", payloadHash: "h", recipientName: "n", phone: "0", address: "a" })
      .returning({ id: orders.id }),
  );
  const add = (quantity: number) =>
    withTx((tx) =>
      tx.insert(orderItems).values({
        shopId, orderId: order!.id, variantId: variantIds[0]!, productName: "p", variantName: "v", sku: "s", priceSatang: 1, quantity, position: 0,
      }),
    );
  await add(99);
  for (const bad of [0, 100]) await expect(add(bad)).rejects.toEqual(constraint("order_items_quantity"));
});
