import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { beforeEach, expect, test } from "vitest";
import { GET } from "@/app/images/[file]/route";
import { getStaffProduct } from "@/services/catalog";
import { addImage, removeImage, reorderImages, setLogo } from "@/services/images";
import { getShop } from "@/services/shop";
import { resetDb, seedProduct, seedShop } from "./helpers";

const dir = process.env.UPLOAD_DIR!;
let shopId: string;
let productId: string;

beforeEach(async () => {
  await resetDb();
  rmSync(dir, { recursive: true, force: true });
  ({ shopId } = await seedShop());
  ({ productId } = await seedProduct(shopId));
});

const photo = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#c33" } });
const get = (file: string, query = "") => GET(new Request(`http://127.0.0.1:3400/images/x${query}`), { params: Promise.resolve({ file }) });

test("ไฟล์ข้อความชื่อ .jpg และไฟล์เกิน 10 MB ถูกปฏิเสธ", async () => {
  const bad = { code: "BAD_IMAGE" };
  await expect(addImage(shopId, productId, Buffer.from("not a photo"))).rejects.toMatchObject(bad);
  await expect(addImage(shopId, productId, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'))).rejects.toMatchObject(bad);
  await expect(addImage(shopId, productId, await photo(9, 9).gif().toBuffer())).rejects.toMatchObject(bad);
  await expect(addImage(shopId, productId, Buffer.alloc(10 * 1024 * 1024 + 1))).rejects.toMatchObject({ code: "IMAGE_TOO_BIG" });
  const truncated = (await photo(800, 800).jpeg().toBuffer()).subarray(0, 400);
  await expect(addImage(shopId, productId, truncated)).rejects.toMatchObject(bad);
  expect(existsSync(dir) ? readdirSync(dir) : []).toEqual([]);
});

test("รูป EXIF orientation 6 ได้ความสูงมากกว่าความกว้าง และไม่เหลือ EXIF", async () => {
  const bytes = await photo(3000, 2000).withExif({ IFD0: { Copyright: "secret-location" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const { file } = await addImage(shopId, productId, bytes);
  const meta = await sharp(join(dir, file)).metadata();
  expect(meta).toMatchObject({ format: "webp", width: 1067, height: 1600 });
  expect(meta.exif).toBeUndefined();
  expect((await getStaffProduct(shopId, productId))!.images).toMatchObject([{ file, width: 1067, height: 1600 }]);
});

test("route คืน 404 สำหรับ ../.env และชื่อที่ไม่มีใน DB", async () => {
  const { file, id } = await addImage(shopId, productId, await photo(1000, 1000).png().toBuffer());
  const ok = await get(file);
  expect(ok.status).toBe(200);
  expect(ok.headers.get("content-type")).toBe("image/webp");
  expect((await sharp(Buffer.from(await (await get(file, "?s=1")).arrayBuffer())).metadata()).width).toBe(480);
  for (const bad of ["../.env", "..%2F.env", ".env", `${"0".repeat(32)}.webp`, file.replace(".webp", "-s.webp")]) expect((await get(bad)).status, bad).toBe(404);
  await removeImage(shopId, id);
  expect((await get(file)).status).toBe(404);
  expect(readdirSync(dir)).toEqual([]);
});

test("เรียงรูปใหม่ได้ และแตะรูปของร้านอื่นไม่ได้", async () => {
  const png = await photo(10, 10).png().toBuffer();
  const a = await addImage(shopId, productId, png);
  const b = await addImage(shopId, productId, png);
  await reorderImages(shopId, productId, [b.id, a.id]);
  expect((await getStaffProduct(shopId, productId))!.images.map((i) => i.id)).toEqual([b.id, a.id]);

  const other = await seedShop("other");
  const notFound = { code: "NOT_FOUND" };
  await expect(removeImage(other.shopId, a.id)).rejects.toMatchObject(notFound);
  await expect(reorderImages(other.shopId, productId, [a.id, b.id])).rejects.toMatchObject(notFound);
  await expect(addImage(other.shopId, productId, png)).rejects.toMatchObject(notFound);
  await expect(reorderImages(shopId, productId, [a.id])).rejects.toMatchObject(notFound);
  expect(readdirSync(dir)).toHaveLength(4);
});

test("เปลี่ยนโลโก้แล้วไฟล์เก่าหายไป", async () => {
  const png = await photo(10, 10).png().toBuffer();
  await setLogo(shopId, png);
  const first = (await getShop()).logoImage!;
  expect((await get(first)).status).toBe(200);
  await setLogo(shopId, png);
  expect((await get(first)).status).toBe(404);
  await setLogo(shopId, null);
  expect((await getShop()).logoImage).toBeNull();
  expect(readdirSync(dir)).toEqual([]);
});
