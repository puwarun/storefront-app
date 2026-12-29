import { randomInt } from "node:crypto";
import { and, asc, desc, eq, exists, ilike, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import { withTx, type Tx } from "@/db/client";
import { categories, orderItems, productImages, products, variants } from "@/db/schema";
import { DbError, UserError } from "@/lib/errors";

export type ProductStatus = (typeof products.$inferSelect)["status"];
export type VariantInput = { id?: string; name: string; sku: string; priceSatang: number; inStock: boolean; stockSku?: string | null; stockUnit?: string | null };
export type ProductInput = { id?: string; name: string; description: string; categoryId: string | null; variants: VariantInput[] };
export type StaffVariant = Required<VariantInput> & { stockError: string | null };
export type Image = { id: string; file: string; width: number; height: number };
export type StaffProduct = {
  id: string;
  slug: string;
  name: string;
  description: string;
  categoryId: string | null;
  status: ProductStatus;
  images: Image[];
  variants: StaffVariant[];
};
export type PublicCard = { slug: string; name: string; image: string | null; fromSatang: number; soldOut: boolean; singleVariantId: string | null };
export type PublicProduct = {
  slug: string;
  name: string;
  description: string;
  images: { file: string; width: number; height: number }[];
  variants: { id: string; name: string; priceSatang: number; inStock: boolean }[];
};
export type VariantHit = { variantId: string; productName: string; variantName: string; image: string | null; priceSatang: number };

const PAGE_SIZE = 24;
const notFound = (what: string) => new UserError("NOT_FOUND", `ไม่พบ${what}`);
const noVariant = () => new UserError("NO_VARIANT", "สินค้าต้องมีแบบที่ขายอยู่อย่างน้อยหนึ่งแบบ");
const containing = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;
const active = isNull(variants.retiredAt);

/** The first photo, as a scalar subquery on the current product. Table names are spelled out because Drizzle can drop them. */
export const coverImage = sql<string | null>`(
  select i.file from ${productImages} i
  where i.shop_id = "products"."shop_id" and i.product_id = "products"."id" order by i.position limit 1)`;

// ---------- What customers see: published products, active variants ----------

const matches = (tx: Tx, q: string) =>
  or(
    ilike(products.name, containing(q)),
    exists(
      tx.select({ one: sql`1` }).from(variants)
        .where(and(eq(variants.shopId, products.shopId), eq(variants.productId, products.id), active, ilike(variants.sku, containing(q)))),
    ),
  );

export async function listCards(
  shopId: string,
  /** `categoryId: null` means products without a category. */
  f: { q?: string; categoryId?: string | null; page?: number; limit?: number },
): Promise<{ cards: PublicCard[]; hasMore: boolean }> {
  const q = f.q?.trim();
  const size = f.limit ?? PAGE_SIZE;
  return withTx(async (tx) => {
    const rows = await tx
      .select({
        slug: products.slug,
        name: products.name,
        image: coverImage,
        fromSatang: sql<number>`coalesce(min(${variants.priceSatang}) filter (where ${variants.inStock}), min(${variants.priceSatang}))`,
        soldOut: sql<boolean>`not bool_or(${variants.inStock})`,
        singleVariantId: sql<string | null>`case when count(*) = 1 then min(${variants.id}::text) end`,
      })
      .from(products)
      .innerJoin(variants, and(eq(variants.shopId, products.shopId), eq(variants.productId, products.id), active))
      .where(
        and(
          eq(products.shopId, shopId),
          eq(products.status, "published"),
          f.categoryId === null ? isNull(products.categoryId) : f.categoryId ? eq(products.categoryId, f.categoryId) : undefined,
          q ? matches(tx, q) : undefined,
        ),
      )
      .groupBy(products.id)
      .orderBy(desc(products.createdAt), asc(products.id))
      .limit(size + 1)
      .offset(((f.page ?? 1) - 1) * size);
    return { cards: rows.slice(0, size), hasMore: rows.length > size };
  });
}

export async function getPublicProduct(shopId: string, slug: string): Promise<PublicProduct | null> {
  const [product] = await loadProducts(shopId, and(eq(products.slug, slug), eq(products.status, "published")));
  return product ? toPublic(product) : null;
}

/** Also used by the back office preview, so the preview cannot differ from the real page. */
export function toPublic(p: StaffProduct): PublicProduct {
  return {
    slug: p.slug,
    name: p.name,
    description: p.description,
    images: p.images.map(({ file, width, height }) => ({ file, width, height })),
    variants: p.variants.map(({ id, name, priceSatang, inStock }) => ({ id, name, priceSatang, inStock })),
  };
}

/** For adding products while editing an order. Only what can be ordered right now. */
export async function searchVariants(shopId: string, q: string): Promise<VariantHit[]> {
  return withTx((tx) =>
    tx
      .select({ variantId: variants.id, productName: products.name, variantName: variants.name, image: coverImage, priceSatang: variants.priceSatang })
      .from(variants)
      .innerJoin(products, and(eq(products.shopId, variants.shopId), eq(products.id, variants.productId)))
      .where(
        and(
          eq(variants.shopId, shopId),
          active,
          variants.inStock,
          eq(products.status, "published"),
          or(ilike(products.name, containing(q.trim())), ilike(variants.sku, containing(q.trim()))),
        ),
      )
      .orderBy(asc(products.name), asc(variants.position))
      .limit(20),
  );
}

// ---------- Back office ----------

async function loadProducts(shopId: string, where?: ReturnType<typeof and>): Promise<StaffProduct[]> {
  return withTx(async (tx) => {
    const rows = await tx.select().from(products).where(and(eq(products.shopId, shopId), where)).orderBy(desc(products.createdAt), asc(products.id));
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const variantRows = await tx.select().from(variants)
      .where(and(eq(variants.shopId, shopId), inArray(variants.productId, ids), active)).orderBy(asc(variants.position));
    const imageRows = await tx.select().from(productImages)
      .where(and(eq(productImages.shopId, shopId), inArray(productImages.productId, ids))).orderBy(asc(productImages.position));
    return rows.map(({ id, slug, name, description, categoryId, status }) => ({
      id, slug, name, description, categoryId, status,
      images: imageRows.filter((i) => i.productId === id).map((i) => ({ id: i.id, file: i.file, width: i.width, height: i.height })),
      variants: variantRows.filter((v) => v.productId === id)
        .map((v) => ({ id: v.id, name: v.name, sku: v.sku, priceSatang: v.priceSatang, inStock: v.inStock, stockSku: v.stockSku, stockUnit: v.stockUnit, stockError: v.stockError })),
    }));
  });
}

export const listStaffProducts = (shopId: string) => loadProducts(shopId);
export const getStaffProduct = async (shopId: string, id: string) => (await loadProducts(shopId, eq(products.id, id)))[0] ?? null;

function newSlug(name: string): string {
  const readable = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  const random = Array.from({ length: 6 }, () => "23456789abcdefghjkmnpqrstvwxyz"[randomInt(30)]).join("");
  return readable ? `${readable}-${random}` : random;
}

/** A variant missing from the list is deleted, or retired when an order already refers to it. */
export async function saveProduct(shopId: string, i: ProductInput): Promise<string> {
  if (i.variants.length === 0) throw noVariant();
  const values = { name: i.name.trim(), description: i.description.trim(), categoryId: i.categoryId };
  try {
    return await withTx(async (tx) => {
      const [product] = i.id
        ? await tx.update(products).set(values).where(and(eq(products.shopId, shopId), eq(products.id, i.id))).returning({ id: products.id })
        : await tx.insert(products).values({ shopId, slug: newSlug(i.name), ...values }).returning({ id: products.id });
      if (!product) throw notFound("สินค้านี้");

      const mine = and(eq(variants.shopId, shopId), eq(variants.productId, product.id), active);
      // Locked, so an order being placed right now is either seen below or sees the change.
      const current = await tx.select({ id: variants.id, stockSku: variants.stockSku, stockUnit: variants.stockUnit }).from(variants).where(mine).orderBy(asc(variants.id)).for("update");
      const kept = i.variants.flatMap((v) => v.id ?? []);
      if (new Set(kept).size !== kept.length || kept.some((id) => !current.some((c) => c.id === id))) throw notFound("แบบสินค้านี้");

      const removed = current.map((c) => c.id).filter((id) => !kept.includes(id));
      if (removed.length > 0) {
        const ordered = (
          await tx.selectDistinct({ id: orderItems.variantId }).from(orderItems)
            .where(and(eq(orderItems.shopId, shopId), inArray(orderItems.variantId, removed)))
        ).map((r) => r.id);
        if (ordered.length > 0) await tx.update(variants).set({ retiredAt: new Date() }).where(and(mine, inArray(variants.id, ordered)));
        const unused = removed.filter((id) => !ordered.includes(id));
        if (unused.length > 0) await tx.delete(variants).where(and(mine, inArray(variants.id, unused)));
      }
      for (const [position, { id, ...v }] of i.variants.entries()) {
        const link = { stockSku: v.stockSku?.trim() || null, stockUnit: v.stockUnit?.trim() || null };
        const before = current.find((c) => c.id === id);
        // While a link stays the same, stock-app decides. A new link counts as sold out until stock-app has answered.
        const same = link.stockSku !== null && before?.stockSku === link.stockSku && before.stockUnit === link.stockUnit;
        const row = { name: v.name.trim(), sku: v.sku.trim(), priceSatang: v.priceSatang, position, ...link, ...(same ? {} : { inStock: link.stockSku === null && v.inStock, stockError: null }) };
        if (id) await tx.update(variants).set(row).where(and(mine, eq(variants.id, id)));
        else await tx.insert(variants).values({ shopId, productId: product.id, ...row });
      }
      return product.id;
    });
  } catch (error) {
    if (error instanceof DbError && error.constraint === "variants_shop_id_sku") {
      throw new UserError("SKU_TAKEN", "มี SKU นี้ในร้านแล้ว รวมถึงแบบที่เลิกขายไปแล้ว กรุณาใช้รหัสอื่น");
    }
    if (error instanceof DbError && error.constraint === "products_category_fk") throw notFound("หมวดหมู่นี้");
    throw error;
  }
}

export async function setProductStatus(shopId: string, id: string, status: ProductStatus): Promise<void> {
  await withTx(async (tx) => {
    const [product] = await tx.update(products).set({ status })
      .where(and(eq(products.shopId, shopId), eq(products.id, id))).returning({ id: products.id });
    if (!product) throw notFound("สินค้านี้");
    if (status !== "published") return;
    const sellable = await tx.select({ id: variants.id }).from(variants)
      .where(and(eq(variants.shopId, shopId), eq(variants.productId, id), active)).limit(1);
    if (sellable.length === 0) throw noVariant();
  });
}

export async function setInStock(shopId: string, variantId: string, inStock: boolean): Promise<void> {
  await withTx(async (tx) => {
    const mine = and(eq(variants.shopId, shopId), eq(variants.id, variantId), active);
    const [variant] = await tx.select({ stockSku: variants.stockSku }).from(variants).where(mine).for("update");
    if (!variant) throw notFound("แบบสินค้านี้");
    if (variant.stockSku !== null) throw new UserError("FOLLOWS_STOCK", "แบบนี้มีของหรือหมดตาม stock-app แก้ยอดที่นั่น หรือเลิกจับคู่ก่อน");
    await tx.update(variants).set({ inStock }).where(mine);
  });
}

export type Category = { id: string; name: string };

export async function listCategories(shopId: string): Promise<Category[]> {
  return withTx((tx) =>
    tx.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.shopId, shopId)).orderBy(asc(categories.position)),
  );
}

/** The list is the whole truth: its order is the shop's order, and a category missing from it is deleted. */
export async function saveCategories(shopId: string, list: { id?: string; name: string }[]): Promise<void> {
  await withTx(async (tx) => {
    const kept = list.flatMap((c) => c.id ?? []);
    const gone = and(eq(categories.shopId, shopId), kept.length ? notInArray(categories.id, kept) : undefined);
    const ids = (await tx.select({ id: categories.id }).from(categories).where(gone)).map((c) => c.id);
    if (ids.length > 0) {
      await tx.update(products).set({ categoryId: null }).where(and(eq(products.shopId, shopId), inArray(products.categoryId, ids)));
      await tx.delete(categories).where(and(eq(categories.shopId, shopId), inArray(categories.id, ids)));
    }
    for (const [position, c] of list.entries()) {
      const row = { name: c.name.trim(), position };
      if (!c.id) await tx.insert(categories).values({ shopId, ...row });
      else {
        const updated = await tx.update(categories).set(row)
          .where(and(eq(categories.shopId, shopId), eq(categories.id, c.id))).returning({ id: categories.id });
        if (updated.length === 0) throw notFound("หมวดหมู่นี้");
      }
    }
  });
}
