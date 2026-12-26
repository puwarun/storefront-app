import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { and, asc, eq } from "drizzle-orm";
import sharp from "sharp";
import { withTx } from "@/db/client";
import { productImages, products, shops } from "@/db/schema";
import { UserError } from "@/lib/errors";

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PER_PRODUCT = 10;
const FORMATS = ["jpeg", "png", "webp"];

const uploadDir = () => resolve(/* turbopackIgnore: true */ process.env.UPLOAD_DIR || "./data/uploads");
const smallName = (file: string) => file.replace(".webp", "-s.webp");
const notFound = () => new UserError("NOT_FOUND", "ไม่พบสินค้าหรือรูปนี้");

/** Re-encodes the photo, which also drops anything hidden in it, such as where it was taken. */
async function store(bytes: Buffer): Promise<{ file: string; width: number; height: number }> {
  if (bytes.length > MAX_BYTES) throw new UserError("IMAGE_TOO_BIG", "รูปต้องมีขนาดไม่เกิน 10 MB");
  let big, small;
  try {
    const open = () => sharp(bytes, { limitInputPixels: 50_000_000 });
    // The format comes from the content, not from the file's name.
    if (!FORMATS.includes((await open().metadata()).format ?? "")) throw new Error("format");
    const fit = (size: number) =>
      open().rotate().resize(size, size, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
    [big, small] = await Promise.all([fit(1600), fit(480)]);
  } catch {
    throw new UserError("BAD_IMAGE", "ไฟล์นี้ไม่ใช่รูป JPEG, PNG หรือ WebP ที่เปิดได้");
  }
  const file = `${randomBytes(16).toString("hex")}.webp`;
  await mkdir(uploadDir(), { recursive: true });
  await Promise.all([writeFile(join(uploadDir(), file), big.data), writeFile(join(uploadDir(), smallName(file)), small.data)]);
  return { file, width: big.info.width, height: big.info.height };
}

async function discard(file: string | null | undefined): Promise<void> {
  if (file) await Promise.all([file, smallName(file)].map((name) => rm(join(uploadDir(), name), { force: true })));
}

export async function addImage(shopId: string, productId: string, bytes: Buffer): Promise<{ id: string; file: string }> {
  const saved = await store(bytes);
  try {
    return await withTx(async (tx) => {
      // Locked, so two uploads at once do not get the same position.
      const [product] = await tx.select({ id: products.id }).from(products)
        .where(and(eq(products.shopId, shopId), eq(products.id, productId))).for("update");
      if (!product) throw notFound();
      const existing = await tx.select({ position: productImages.position }).from(productImages)
        .where(and(eq(productImages.shopId, shopId), eq(productImages.productId, productId))).orderBy(asc(productImages.position));
      if (existing.length >= MAX_PER_PRODUCT) throw new UserError("TOO_MANY_IMAGES", `ใส่รูปได้ไม่เกิน ${MAX_PER_PRODUCT} รูปต่อสินค้า`);
      const [image] = await tx.insert(productImages)
        .values({ shopId, productId, ...saved, position: (existing.at(-1)?.position ?? -1) + 1 })
        .returning({ id: productImages.id, file: productImages.file });
      return image!;
    });
  } catch (error) {
    await discard(saved.file);
    throw error;
  }
}

/** `ids` must be exactly the product's photos, so a stale screen cannot drop one. */
export async function reorderImages(shopId: string, productId: string, ids: string[]): Promise<void> {
  await withTx(async (tx) => {
    const mine = and(eq(productImages.shopId, shopId), eq(productImages.productId, productId));
    const current = (await tx.select({ id: productImages.id }).from(productImages).where(mine).orderBy(asc(productImages.id)).for("update")).map((r) => r.id);
    if (current.length === 0 || current.join() !== [...ids].sort().join()) throw notFound();
    for (const [position, id] of ids.entries()) await tx.update(productImages).set({ position }).where(and(mine, eq(productImages.id, id)));
  });
}

export async function removeImage(shopId: string, imageId: string): Promise<void> {
  const [removed] = await withTx((tx) =>
    tx.delete(productImages).where(and(eq(productImages.shopId, shopId), eq(productImages.id, imageId))).returning({ file: productImages.file }),
  );
  if (!removed) throw notFound();
  await discard(removed.file);
}

export async function setLogo(shopId: string, bytes: Buffer | null): Promise<void> {
  const saved = bytes && (await store(bytes));
  const old = await withTx(async (tx) => {
    const [shop] = await tx.select({ logo: shops.logoImage }).from(shops).where(eq(shops.id, shopId)).for("update");
    await tx.update(shops).set({ logoImage: saved?.file ?? null }).where(eq(shops.id, shopId));
    return shop?.logo;
  });
  await discard(old);
}

/** Null unless the database knows the file, so the address can never reach anything else on disk. */
export async function readImage(file: string, small: boolean): Promise<Buffer | null> {
  if (!/^[0-9a-f]{32}\.webp$/.test(file)) return null;
  const known = await withTx(async (tx) => {
    const [image] = await tx.select({ file: productImages.file }).from(productImages).where(eq(productImages.file, file));
    const [logo] = image ? [image] : await tx.select({ file: shops.logoImage }).from(shops).where(eq(shops.logoImage, file));
    return image ?? logo;
  });
  if (!known) return null;
  return readFile(join(uploadDir(), small ? smallName(file) : file)).catch(() => null);
}
