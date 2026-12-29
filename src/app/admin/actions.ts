"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { login, logout } from "@/auth/staff";
import { normalizePhone } from "@/domain/phone";
import { publicAction, staffAction } from "@/lib/action";
import { UserError } from "@/lib/errors";
import { clearSessionCookie, getSessionToken, setSessionCookie } from "@/lib/request";
import { getStaffProduct, listCategories, saveCategories, saveProduct, setInStock, setProductStatus } from "@/services/catalog";
import { addImage, removeImage, reorderImages, setLogo } from "@/services/images";
import { retryNotification, sendAlerts } from "@/services/notifications";
import { cancelOrder, confirmOrder, getOrderLink, renewOrderLink, setShipping, shipOrder } from "@/services/order-admin";
import { updateShop } from "@/services/shop";
import { checkStockLinks, resolveStuck, syncStock } from "@/services/stock";

const id = z.uuid();
const satang = z.int().min(0).max(1_000_000_000);
const text = (max: number, what: string) => z.string().trim().min(1, `กรุณาใส่${what}`).max(max, `${what}ยาวเกินไป`);
const ref = z.object({ id, version: z.int() });
const withShipping = ref.extend({ shippingSatang: satang });
const nothing = z.undefined();

export const loginAction = publicAction(z.object({ email: z.string().max(320), password: z.string().max(1000) }), async ({ ip }, input) => {
  await setSessionCookie((await login({ ...input, ip })).token);
  redirect("/admin/orders");
});

export const logoutAction = publicAction(nothing, async () => {
  const token = await getSessionToken();
  if (token) await logout(token);
  await clearSessionCookie();
  redirect("/admin/login");
});

// ---------- Orders ----------

export const confirmOrderAction = staffAction(withShipping, async (staff, i) => {
  await confirmOrder(staff, i);
  after(syncStock);
});
export const setShippingAction = staffAction(withShipping, setShipping);
export const shipOrderAction = staffAction(ref, shipOrder);
export const cancelOrderAction = staffAction(ref.extend({ reason: z.string().max(500) }), async (staff, i) => {
  await cancelOrder(staff, i);
  await syncStock(); // the page that follows then shows that the goods are back
});
export const resolveStockAction = staffAction(z.object({ id, how: z.enum(["retry", "settled"]) }), async (staff, i) => {
  await resolveStuck(staff, i);
  if (i.how === "retry") await syncStock();
});
export const orderLinkAction = staffAction(id, getOrderLink);
export const renewLinkAction = staffAction(id, renewOrderLink);
export const retryAlertAction = staffAction(id, async (staff, orderId) => {
  await retryNotification(staff, orderId);
  after(sendAlerts);
});

// ---------- Products ----------

const link = z.string().trim().max(60, "SKU หรือหน่วยในสต๊อกยาวเกินไป").nullable().transform((v) => v || null);
const product = z.object({
  id: id.optional(),
  name: text(200, "ชื่อสินค้า"),
  description: z.string().max(5000, "รายละเอียดยาวเกินไป"),
  categoryId: id.nullable(),
  variants: z
    .array(z.object({ id: id.optional(), name: text(100, "ชื่อแบบ"), sku: text(60, " SKU"), priceSatang: satang, inStock: z.boolean(), stockSku: link, stockUnit: link }))
    .max(50, "ใส่ได้ไม่เกิน 50 แบบ"),
});
export const saveProductAction = staffAction(product, async (staff, input) => {
  await checkStockLinks(input.variants, input.id ? (await getStaffProduct(staff.shopId, input.id))?.variants : []);
  const productId = await saveProduct(staff.shopId, input);
  if (input.variants.some((v) => v.stockSku)) await syncStock();
  return { id: productId, variants: (await getStaffProduct(staff.shopId, productId))?.variants ?? [] };
});
export const setStatusAction = staffAction(z.object({ id, status: z.enum(["draft", "published", "archived"]) }), (staff, i) => setProductStatus(staff.shopId, i.id, i.status));
export const setInStockAction = staffAction(z.object({ variantId: id, inStock: z.boolean() }), (staff, i) => setInStock(staff.shopId, i.variantId, i.inStock));

async function photo(form: FormData): Promise<Buffer> {
  const file = form.get("file");
  if (!(file instanceof File)) throw new UserError("BAD_IMAGE", "กรุณาเลือกรูป");
  return Buffer.from(await file.arrayBuffer());
}
export const addImageAction = staffAction(z.instanceof(FormData), async (staff, form) => {
  await addImage(staff.shopId, id.parse(form.get("productId")), await photo(form));
});
export const removeImageAction = staffAction(id, (staff, imageId) => removeImage(staff.shopId, imageId));
export const reorderImagesAction = staffAction(z.object({ productId: id, ids: z.array(id).max(50) }), (staff, i) => reorderImages(staff.shopId, i.productId, i.ids));

// ---------- Shop ----------

export const saveCategoriesAction = staffAction(
  z.array(z.object({ id: id.optional(), name: text(60, "ชื่อหมวดหมู่") })).max(50, "ใส่ได้ไม่เกิน 50 หมวด"),
  async (staff, list) => {
    await saveCategories(staff.shopId, list);
    return listCategories(staff.shopId);
  },
);
export const saveShopAction = staffAction(
  z.object({ name: text(100, "ชื่อร้าน"), phone: z.string().trim().max(40), lineId: z.string().trim().max(60), afterOrderText: z.string().trim().max(1000) }),
  (staff, i) => updateShop(staff.shopId, { ...i, phone: i.phone && normalizePhone(i.phone) }),
);
export const setLogoAction = staffAction(z.instanceof(FormData), async (staff, form) => setLogo(staff.shopId, await photo(form)));
export const removeLogoAction = staffAction(nothing, (staff) => setLogo(staff.shopId, null));
