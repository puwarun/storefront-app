import sharp from "sharp";
import { closeDb, withTx } from "../src/db/client";
import { variants } from "../src/db/schema";
import { listCategories, saveCategories, saveProduct, setProductStatus } from "../src/services/catalog";
import { addImage } from "../src/services/images";
import { ensureShop } from "../src/services/shop";
import { run } from "./prompt";

// Drawn here, so the sample photos belong to nobody else.
const scene = (background: string, shape: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="1200" height="1200"><rect width="400" height="400" fill="${background}"/><ellipse cx="200" cy="345" rx="120" ry="14" fill="#000" opacity=".12"/>${shape}</svg>`;
const bottle = (liquid: string, label: string) => `
  <rect x="178" y="52" width="44" height="34" rx="5" fill="#b8231a"/>
  <path d="M182 86h36v42c0 22 32 30 32 64v132c0 12-8 20-20 20h-60c-12 0-20-8-20-20V192c0-34 32-42 32-64z" fill="${liquid}"/>
  <path d="M162 200c0-20 14-30 22-42v170h-14c-5 0-8-4-8-8z" fill="#fff" opacity=".18"/>
  <rect x="150" y="214" width="100" height="84" fill="${label}"/><circle cx="200" cy="256" r="26" fill="${liquid}"/><path d="M182 256q18-20 36 0q-18 20-36 0z" fill="${label}"/>`;
const jar = (content: string, lid: string) => `
  <rect x="122" y="104" width="156" height="40" rx="8" fill="${lid}"/>
  <path d="M130 144h140c14 10 20 24 20 42v130c0 16-12 28-28 28H138c-16 0-28-12-28-28V186c0-18 6-32 20-42z" fill="${content}"/>
  <rect x="110" y="206" width="180" height="82" fill="#fff"/><path d="M132 247h136M150 230h100M150 264h100" stroke="${lid}" stroke-width="8"/>`;
const sack = (cloth: string, mark: string) => `
  <path d="M120 96c30 12 130 12 160 0l-10 34c26 54 34 120 26 186-2 18-16 28-34 28H138c-18 0-32-10-34-28-8-66 0-132 26-186z" fill="${cloth}"/>
  <path d="M130 130c40 12 100 12 140 0" stroke="${mark}" stroke-width="8" fill="none"/>
  <g fill="${mark}"><ellipse cx="200" cy="214" rx="11" ry="25"/><ellipse cx="168" cy="244" rx="11" ry="25" transform="rotate(-32 168 244)"/><ellipse cx="232" cy="244" rx="11" ry="25" transform="rotate(32 232 244)"/><rect x="196" y="236" width="8" height="62"/></g>`;
const packet = (front: string, mark: string, detail: string) => `
  <path d="M112 84h176l-6 14 6 14v232H112V112l6-14z" fill="${front}"/><path d="M112 112h176" stroke="#000" opacity=".15" stroke-width="3"/>
  <circle cx="200" cy="222" r="62" fill="${mark}"/>${detail}`;

type Sample = { name: string; description: string; category: string; image: string; variants: [name: string, sku: string, baht: number, inStock?: boolean][] };
const CATEGORIES = ["เครื่องปรุง", "ข้าวและของแห้ง", "เครื่องดื่ม"];
const SAMPLES: Sample[] = [
  { name: "ชาไทยใบ คั่วเข้ม", category: "เครื่องดื่ม", description: "ใบชาสำหรับชงชาเย็น\nใช้ 2 ช้อนโต๊ะต่อน้ำร้อน 1 แก้ว", image: scene("#f7dfc2", packet("#c4581d", "#fff1d6", `<path d="M164 200h72l-8 56h-56z" fill="#c4581d"/><path d="M236 210q26 4 0 30" stroke="#c4581d" stroke-width="8" fill="none"/>`)), variants: [["ถุง 400 กรัม", "TEA-400", 95]] },
  { name: "กาแฟโบราณ บดหยาบ", category: "เครื่องดื่ม", description: "กาแฟคั่วผสมข้าวโพดและงา ชงด้วยถุงกรองผ้า", image: scene("#dfe7e3", packet("#4a2c1d", "#e8c9a0", `<ellipse cx="200" cy="222" rx="26" ry="38" fill="#4a2c1d" transform="rotate(24 200 222)"/><path d="M190 190q22 32 18 66" stroke="#e8c9a0" stroke-width="6" fill="none"/>`)), variants: [["ถุง 500 กรัม", "COF-500", 120, false]] },
  { name: "ถั่วเขียวเลาะเปลือก", category: "ข้าวและของแห้ง", description: "แช่น้ำ 2 ชั่วโมงก่อนนึ่ง", image: scene("#e4eccf", packet("#f3d34a", "#fff", `<g fill="#d9a916"><circle cx="180" cy="208" r="13"/><circle cx="214" cy="202" r="13"/><circle cx="198" cy="234" r="13"/><circle cx="228" cy="236" r="13"/><circle cx="170" cy="240" r="13"/></g>`)), variants: [["ถุง 500 กรัม", "BEAN-500", 38.5]] },
  { name: "ข้าวหอมมะลิ เก็บเกี่ยวใหม่", category: "ข้าวและของแห้ง", description: "ข้าวใหม่ เมล็ดนุ่ม ใส่น้ำน้อยกว่าข้าวเก่าเล็กน้อย\nเก็บในที่แห้งและปิดปากถุงให้สนิท", image: scene("#d5e3f3", sack("#fbfaf5", "#16305c")), variants: [["ถุง 1 กิโลกรัม", "RICE-1", 55], ["ถุง 5 กิโลกรัม", "RICE-5", 245], ["กระสอบ 15 กิโลกรัม", "RICE-15", 690, false]] },
  { name: "น้ำตาลปึก", category: "เครื่องปรุง", description: "น้ำตาลมะพร้าว หอม ละลายง่าย", image: scene("#f3e3d3", jar("#c98a4b", "#7c4a22")), variants: [["กระปุก 500 กรัม", "SUGAR-500", 65]] },
  { name: "กะปิ", category: "เครื่องปรุง", description: "กะปิเคย กลิ่นหอม ใช้ตำน้ำพริกหรือคลุกข้าว", image: scene("#ecd9e2", jar("#7a3b52", "#c5281c")), variants: [["กระปุก 200 กรัม", "KAPI-200", 80], ["กระปุก 500 กรัม", "KAPI-500", 185]] },
  { name: "ซีอิ๊วดำ หวานน้อย", category: "เครื่องปรุง", description: "ใช้ผัดซีอิ๊วและหมักหมู", image: scene("#dde6df", bottle("#2a1a14", "#ffd21f")), variants: [["ขวด 700 มล.", "SOY-700", 48]] },
  { name: "น้ำปลาแท้ หมัก 18 เดือน", category: "เครื่องปรุง", description: "หมักจากปลากะตักและเกลือทะเล\nเปิดแล้วเก็บในตู้เย็นเพื่อรักษาสี", image: scene("#d3e6ea", bottle("#a4481a", "#fff")), variants: [["ขวด 700 มล.", "FISH-700", 42], ["ลัง 12 ขวด", "FISH-12", 480]] },
];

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
        description: s.description,
        categoryId: categories.find((c) => c.name === s.category)?.id ?? null,
        variants: s.variants.map(([name, sku, baht, inStock = true]) => ({ name, sku, priceSatang: Math.round(baht * 100), inStock })),
      });
      await addImage(shopId, id, await sharp(Buffer.from(s.image)).png().toBuffer());
      await setProductStatus(shopId, id, "published");
    }
    console.log(missing.length ? `ใส่สินค้าตัวอย่าง ${missing.length} รายการแล้ว` : "มีสินค้าตัวอย่างอยู่แล้ว ไม่ได้เพิ่ม");
  } finally {
    await closeDb();
  }
});
