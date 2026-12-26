import { sql } from "drizzle-orm";
import { withTx } from "@/db/client";
import { products, shops, users, variants } from "@/db/schema";

export async function resetDb(): Promise<void> {
  await withTx(async (tx) => {
    const { rows } = await tx.execute<{ db: string; tables: string | null }>(
      sql`select current_database() as db, string_agg(format('%I', tablename), ', ') as tables from pg_tables where schemaname = 'public'`,
    );
    if (rows[0]?.db !== "storefront_test") throw new Error(`refusing to truncate ${rows[0]?.db}`);
    if (rows[0].tables) await tx.execute(sql.raw(`truncate ${rows[0].tables} cascade`));
  });
}

let counter = 0;

export async function seedShop(slug = "shop"): Promise<{ shopId: string; staffId: string }> {
  return withTx(async (tx) => {
    const [shop] = await tx.insert(shops).values({ slug, name: `ร้าน ${slug}` }).returning({ id: shops.id });
    const [user] = await tx
      .insert(users)
      .values({ shopId: shop!.id, email: `staff${++counter}@example.test`, name: "พนักงาน", passwordHash: "not-a-real-hash" })
      .returning({ id: users.id });
    return { shopId: shop!.id, staffId: user!.id };
  });
}

type SeedVariant = { name: string; sku: string; priceSatang: number; inStock?: boolean };

export async function seedProduct(
  shopId: string,
  i: { name?: string; status?: "draft" | "published" | "archived"; variants?: SeedVariant[] } = {},
): Promise<{ productId: string; variantIds: string[] }> {
  const n = ++counter;
  const list = i.variants ?? [{ name: "ปกติ", sku: `SKU-${n}`, priceSatang: 12000 }];
  return withTx(async (tx) => {
    const [product] = await tx
      .insert(products)
      .values({ shopId, name: i.name ?? `สินค้า ${n}`, slug: `p-${n}`, status: i.status ?? "published" })
      .returning({ id: products.id });
    const rows = await tx
      .insert(variants)
      .values(list.map((v, position) => ({ shopId, productId: product!.id, position, ...v })))
      .returning({ id: variants.id });
    return { productId: product!.id, variantIds: rows.map((r) => r.id) };
  });
}
