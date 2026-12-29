import { readFile } from "node:fs/promises";
import { closeDb, withTx } from "../src/db/client";
import { variants } from "../src/db/schema";
import { listCategories, saveCategories, saveProduct, setProductStatus } from "../src/services/catalog";
import { addImage } from "../src/services/images";
import { ensureShop } from "../src/services/shop";
import { run } from "./prompt";

type Sample = { name: string; code: string; photo: string; category: string; description: string; variants: [name: string, sku: string, baht: number, inStock?: boolean][] };
const CATEGORIES = ["เครื่องปรุง", "ของแห้งและอาหารสำเร็จรูป", "เครื่องดื่ม", "ขนม"];
// Real products. Prices are examples, not quotes. Photos: see sample-photos/CREDITS.md.
const SAMPLES: Sample[] = [
  { name: "ถั่วปากอ้าอบเกลือ ทองการ์เด้น", code: "8850291320804", photo: "tonggarden", category: "ขนม", description: "ถั่วปากอ้าอบเกลือ พร้อมทาน", variants: [["ซอง 40 กรัม", "TONG-40", 20]] },
  { name: "เลย์ รสแสร้งว่ากุ้ง", code: "8850718813964", photo: "lays", category: "ขนม", description: "มันฝรั่งทอดกรอบ รสแสร้งว่ากุ้ง", variants: [["ซอง 48 กรัม", "LAYS-48", 30]] },
  { name: "สาหร่ายอบปรุงรส เถ้าแก่น้อย", code: "8858702425209", photo: "laver", category: "ขนม", description: "สาหร่ายอบปรุงรส รสดั้งเดิม", variants: [["ซอง", "TKN-LAVER", 25]] },
  { name: "สาหร่ายแผ่นกรอบ บิ๊กชีท เถ้าแก่น้อย", code: "8858702402385", photo: "seaweed", category: "ขนม", description: "สาหร่ายกรอบแผ่นใหญ่ รสคลาสสิก", variants: [["ซอง", "TKN-BIG", 39]] },
  { name: "น้ำมะพร้าว บี", code: "8857122668418", photo: "be", category: "เครื่องดื่ม", description: "น้ำมะพร้าวกระป๋อง แช่เย็นก่อนดื่ม", variants: [["กระป๋อง 520 มล.", "BE-520", 35, false]] },
  { name: "น้ำมะพร้าว โคโค่แม็ก", code: "8850161160851", photo: "cocomax", category: "เครื่องดื่ม", description: "น้ำมะพร้าวบรรจุขวด แช่เย็นก่อนดื่ม", variants: [["ขวด 350 มล.", "COCO-350", 32]] },
  { name: "เนสกาแฟ เรดคัพ", code: "8850124022981", photo: "nescafe", category: "เครื่องดื่ม", description: "กาแฟสำเร็จรูปผสมกาแฟคั่วบดละเอียด", variants: [["ถุง 90 กรัม", "NES-90", 75]] },
  { name: "ชาไทย ตรามือ", code: "8850370481129", photo: "thaitea", category: "เครื่องดื่ม", description: "ชาผงปรุงสำเร็จสำหรับชงชาไทย", variants: [["กระป๋อง 200 กรัม", "CTM-200", 120]] },
  { name: "คอร์นเฟลกส์ เคลล็อกส์", code: "8852756303056", photo: "cornflakes", category: "ของแห้งและอาหารสำเร็จรูป", description: "ซีเรียลข้าวโพดอบกรอบ ทานกับนม", variants: [["กล่อง 150 กรัม", "KEL-150", 79]] },
  { name: "วุ้นเส้นก๋วยเตี๋ยวเรือน้ำตก มังกรคู่", code: "8850122801038", photo: "noodle", category: "ของแห้งและอาหารสำเร็จรูป", description: "วุ้นเส้นกึ่งสำเร็จรูปแบบถ้วย เติมน้ำร้อน", variants: [["ถ้วย 55 กรัม", "DD-55", 25]] },
  { name: "น้ำตาลทรายขาวบริสุทธิ์ ษฎา", code: "8854570000012", photo: "sugar", category: "ของแห้งและอาหารสำเร็จรูป", description: "น้ำตาลทรายขาวบริสุทธิ์", variants: [["ถุง 1 กิโลกรัม", "SADA-1", 28]] },
  { name: "กะทิ อร่อยดี", code: "8851613101378", photo: "coconutmilk", category: "ของแห้งและอาหารสำเร็จรูป", description: "กะทิกล่อง ใช้ทำแกงและขนม", variants: [["กล่อง 250 มล.", "AROY-250", 32], ["แพ็ก 6 กล่อง", "AROY-250X6", 185]] },
  { name: "ซอสปรุงรส เด็กสมบูรณ์ ฝาเขียว", code: "8850206212507", photo: "greencap", category: "เครื่องปรุง", description: "ใช้ปรุงรส หมัก หรือเหยาะไข่ดาว", variants: [["ขวด 140 มล.", "DSB-G140", 22]] },
  { name: "ซีอิ๊วขาวเห็ดหอม เด็กสมบูรณ์", code: "8850206010028", photo: "mushroom", category: "เครื่องปรุง", description: "ซีอิ๊วขาวกลิ่นเห็ดหอม ใช้ผัดหรือทำน้ำซุป", variants: [["ขวด 700 มล.", "DSB-M700", 58]] },
  { name: "ซอสปรุงรส แม็กกี้", code: "8850124065421", photo: "maggi", category: "เครื่องปรุง", description: "ซอสปรุงรสสำหรับผัด หมัก และจิ้ม", variants: [["ขวด 680 มล.", "MAGGI-680", 62]] },
  { name: "ซอสหอยนางรม แม่ครัว", code: "8850038400035", photo: "oyster", category: "เครื่องปรุง", description: "ใช้ผัดผักและหมักเนื้อ", variants: [["ขวด 600 มล.", "MK-600", 55], ["ลัง 12 ขวด", "MK-600X12", 630]] },
];
const credit = (code: string) => `รูปดัดแปลงจาก Open Food Facts (CC BY-SA 3.0) รหัส ${code}`;

await run(async () => {
  try {
    const shopId = await ensureShop("ร้านชำตัวอย่าง");
    const known = new Set((await withTx((tx) => tx.select({ sku: variants.sku }).from(variants))).map((v) => v.sku));
    const missing = SAMPLES.filter((s) => !s.variants.some(([, sku]) => known.has(sku)));
    if (missing.length > 0) {
      const existing = await listCategories(shopId);
      await saveCategories(shopId, [...existing, ...CATEGORIES.filter((name) => !existing.some((c) => c.name === name)).map((name) => ({ name }))]);
    }
    const categories = await listCategories(shopId);
    for (const s of missing) {
      const id = await saveProduct(shopId, {
        name: s.name,
        description: `${s.description}\n\n${credit(s.code)}`,
        categoryId: categories.find((c) => c.name === s.category)?.id ?? null,
        variants: s.variants.map(([name, sku, baht, inStock = true]) => ({ name, sku, priceSatang: Math.round(baht * 100), inStock })),
      });
      await addImage(shopId, id, await readFile(new URL(`./sample-photos/${s.photo}.webp`, import.meta.url)));
      await setProductStatus(shopId, id, "published");
    }
    console.log(missing.length ? `ใส่สินค้าตัวอย่าง ${missing.length} รายการแล้ว` : "มีสินค้าตัวอย่างอยู่แล้ว ไม่ได้เพิ่ม");
  } finally {
    await closeDb();
  }
});
