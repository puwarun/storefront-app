import { eq } from "drizzle-orm";
import { cache } from "react";
import { withTx } from "@/db/client";
import { shops } from "@/db/schema";

export type Shop = typeof shops.$inferSelect;

export const shopSlug = () => process.env.SHOP_SLUG || "shop";

/** The one shop this site serves. Cached for one request. */
export const getShop = cache(async (): Promise<Shop> => {
  const [shop] = await withTx((tx) => tx.select().from(shops).where(eq(shops.slug, shopSlug())));
  if (!shop) throw new Error(`shop "${shopSlug()}" does not exist: run pnpm staff add or pnpm seed`);
  return shop;
});

export async function ensureShop(name: string): Promise<string> {
  return withTx(async (tx) => {
    await tx.insert(shops).values({ slug: shopSlug(), name }).onConflictDoNothing();
    const [shop] = await tx.select({ id: shops.id }).from(shops).where(eq(shops.slug, shopSlug()));
    return shop!.id;
  });
}

export type ShopInput = { name: string; phone: string; lineId: string; afterOrderText: string };

export async function updateShop(shopId: string, i: ShopInput): Promise<void> {
  await withTx((tx) => tx.update(shops).set(i).where(eq(shops.id, shopId)));
}
