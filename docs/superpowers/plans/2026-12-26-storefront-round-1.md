# Storefront รอบแรก Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เว็บโชว์สินค้าแบบ card ที่ลูกค้าใส่ตะกร้า ส่งออเดอร์ และแก้ออเดอร์ได้จนกว่าร้านจะรับเรื่อง พร้อมหลังร้านและอีเมลแจ้งเตือน

**Architecture:** Next.js แอปเดียว หน้าจอเรียก service เท่านั้น ทุก service รับ `shopId` ราคาและยอดคำนวณที่ server จุดเดียวใน `src/services/orders.ts` อีเมลเขียนลงตาราง outbox ใน transaction เดียวกับออเดอร์ แล้วส่งภายหลัง

**Tech Stack:** Node 24, pnpm 9.15.9, Next.js 16.5.3, React 19.3.1, TypeScript ~6.0, ESLint 9, Drizzle ORM 0.45.4 + drizzle-kit 0.31.11, pg 8.23.1, PostgreSQL 17, zod 4.6.7, Tailwind 4.3.5, Vitest 5.1.2 (ชุดเดียวกับ `stock-app`), @node-rs/argon2 2, sharp, nodemailer, Playwright (stable ล่าสุด)

**Spec:** `docs/superpowers/specs/2026-12-26-storefront-design.md`

## Global Constraints

- port ผูกกับ `127.0.0.1`: เว็บ 3400, PostgreSQL 55434; Compose project ชื่อ `storefront`; ห้ามแก้ไฟล์ใน `~/Desktop/stock-app`
- เงินเป็นจำนวนเต็มสตางค์ (`integer`) ชื่อลงท้าย `Satang`; เวลาเป็น `timestamptz` แสดงเป็น `Asia/Bangkok`; ข้อความ UI ภาษาไทย
- ทุกตารางของร้านมี `shop_id NOT NULL` และ FK ระหว่างกันรวม `shop_id`
- `src/app/**` ห้าม import `src/db` ตรง (บังคับด้วย ESLint แบบ `stock-app`)
- รหัสผ่านขั้นต่ำ 12 ตัว Argon2id (m=19456 t=2 p=1); session idle 12 ชั่วโมง สูงสุด 7 วัน; ผิด 5 ครั้งใน 15 นาทีต่อบัญชีพัก 15 นาที; ผิด 20 ครั้งใน 15 นาทีต่อ IP
- จำนวนต่อแบบสินค้า 1-99; สั่งได้ 30 ครั้งต่อ IP ต่อชั่วโมง (`ORDER_LIMIT_PER_HOUR`); เชื่อ `x-forwarded-for` เฉพาะเมื่อ `TRUST_PROXY=1`
- secret และที่อยู่อีเมลอยู่ใน `.env` ที่ gitignore เท่านั้น ห้ามมีในโค้ด เทสต์ หรือ `.env.example`
- ห้าม log ชื่อ เบอร์ ที่อยู่ หรือลิงก์ออเดอร์
- เทสต์ห้ามส่งอีเมลจริง; commit ในเครื่องหลังจบแต่ละ task ห้าม push

## Review Focus

1. ตะกร้าค้างจากหลายวันก่อนมีแบบที่เลิกขายแล้ว หรือข้อมูลในเบราว์เซอร์เสีย: หน้าเว็บต้องไม่พังและบอกว่าเอาอะไรออก (Task 8)
2. เบอร์โทรพิมพ์เป็น `081-234-5678`, `+66812345678` หรือเลขไทย: ต้องรับได้และเก็บรูปแบบเดียว (Task 5)
3. รูปแนวตั้งจากมือถือ: ต้องไม่ตะแคงหลังย่อ (Task 4)
4. สั่งสำเร็จแล้วกดย้อนกลับ: ตะกร้าต้องว่าง ไม่เผลอสั่งซ้ำ (Task 8)
5. เปิดเว็บสองแท็บแล้วใส่ตะกร้าทั้งคู่: ของต้องไม่หาย (Task 8)

## File Structure

| Path | หน้าที่ |
|---|---|
| `compose.yaml`, `drizzle/`, `scripts/{init-env,migrate,staff,seed}.ts` | ฐานข้อมูลและคำสั่งดูแล |
| `src/db/{client,schema,migrate}.ts` | ตารางและ transaction |
| `src/auth/{password,session,throttle}.ts` | ตัวตนฝั่งร้าน |
| `src/domain/{money,phone,order-status}.ts` | ฟังก์ชันล้วน ไม่แตะ DB |
| `src/services/{shop,catalog,images,orders,order-admin,notifications}.ts` | กติกา หนึ่งไฟล์ต่อเรื่อง |
| `src/lib/{action,request-ip,order-link,mailer}.ts` | ตัวเชื่อมกับภายนอก |
| `src/app/(store)/`, `src/app/admin/` | หน้าลูกค้าและหลังร้าน |
| `src/cart/` | ตะกร้าในเบราว์เซอร์ |
| `tests/{unit,integration,e2e}/` | เทสต์ |

---

### Task 1: โครงโปรเจกต์และฐานข้อมูล

**Files:** Create `package.json`, `compose.yaml`, `.gitignore`, `.env.example`, `eslint.config.mjs`, `vitest.config.ts`, `scripts/{init-env,migrate}.ts`, `src/db/*`, `drizzle/*`, `src/app/{layout,page}.tsx` · Test `tests/integration/{schema.test,helpers,env,global-setup}.ts`

**Interfaces — Produces:**
```ts
type Tx
withTx<T>(fn: (tx: Tx) => Promise<T>): Promise<T>
// tests/integration/helpers.ts
resetDb(): Promise<void>   // ปฏิเสธถ้า database ไม่ใช่ storefront_test
seedShop(slug?: string): Promise<{ shopId: string; staffId: string }>
seedProduct(shopId: string, i?: { name?: string; status?: ProductStatus; variants?: { name: string; sku: string; priceSatang: number; inStock?: boolean }[] }): Promise<{ productId: string; variantIds: string[] }>
```
ตาราง: `shops(name, slug, logo_image, phone, line_id, after_order_text)`, `users(shop_id, email unique, name, password_hash, disabled_at)`, `sessions(token_hash, user_id, last_seen_at, expires_at)`, `login_attempts(email, ip, succeeded, at)`, `categories(name, position)`, `products(name, slug, description, category_id, status)`, `product_images(product_id, file, width, height, position)`, `variants(product_id, name, sku, price_satang, in_stock, retired_at, position)`, `orders(number, idempotency_key, payload_hash, status, version, link_version, recipient_name, phone, address, note, shipping_satang, placed_at)`, `order_items(order_id, variant_id, product_name, variant_name, sku, price_satang, quantity)`, `order_events(order_id, kind, actor_user_id null = ลูกค้า, detail jsonb, at)`, `order_attempts(ip, at)`, `notifications(order_id, kind, status, attempts, next_attempt_at, last_error)`
unique: `(shop_id, sku)`, `(shop_id, products.slug)`, `(shop_id, orders.number)`, `(shop_id, idempotency_key)` · CHECK: `price_satang >= 0`, `quantity between 1 and 99`, `shipping_satang >= 0`

- [ ] **Step 1:** `git init` (branch `main`), scaffold ตาม `stock-app`; `init-env` สุ่ม `POSTGRES_PASSWORD` และ `ORDER_LINK_SECRET` (32 bytes) ลง `.env` สิทธิ์ `0600` ไม่ทับไฟล์เดิม; database `storefront` และ `storefront_test`
- [ ] **Step 2: เทสต์**
```ts
test('แบบสินค้าของร้าน A ชี้ไปสินค้าของร้าน B ไม่ได้', ...)   // rejects: foreign key
test('SKU ซ้ำในร้านเดียวไม่ได้ แต่ต่างร้านได้', ...)
test('จำนวน 0 และ 100 ถูก CHECK ปฏิเสธ', ...)
```
- [ ] **Step 3:** Run `pnpm test:int schema` · FAIL → ทำ schema และ migration → PASS และ `pnpm lint && pnpm typecheck && pnpm build` ผ่าน · Commit `feat: project foundation`

### Task 2: Login ฝั่งร้าน

**Files:** Create `src/auth/*`, `src/lib/{action,request-ip}.ts`, `scripts/staff.ts` · Test `tests/integration/{auth,action}.test.ts`

**Interfaces — Produces:**
```ts
login(i: { email: string; password: string; ip: string; now?: Date }): Promise<{ token: string }>
getStaff(token: string, now?: Date): Promise<Staff | null>     // type Staff = { userId: string; shopId: string; name: string }
logout(token: string): Promise<void>
createStaff(i: { shopSlug: string; email: string; name: string; password: string }): Promise<string>
setStaffPassword(email: string, password: string): Promise<void>
disableStaff(email: string): Promise<void>                      // ปิดบัญชี และยกเลิกทุก session
requireStaff(): Promise<Staff>                                  // อ่าน cookie `sid`; ไม่มีให้ redirect /admin/login
class UserError extends Error { code: string }                  // ข้อความไทยแสดงผู้ใช้ได้
type ActionResult<T> = { ok: true; data: T } | { ok: false; message: string; code?: string; ref?: string }
staffAction<I, O>(schema: ZodType<I>, fn: (staff: Staff, input: I) => Promise<O>): (input: unknown) => Promise<ActionResult<O>>
publicAction<I, O>(schema: ZodType<I>, fn: (c: { shopId: string; ip: string }, input: I) => Promise<O>): (input: unknown) => Promise<ActionResult<O>>
```
CLI: `pnpm staff add|reset-password|disable --email <e>` ถามรหัสทาง TTY ไม่รับทาง argument · cookie `HttpOnly; SameSite=Lax; Path=/` และ `Secure` เมื่อ production · ทั้งสอง action ตรวจ `Origin` กับ `APP_URL`

- [ ] **Step 1: เทสต์**
```ts
test('อีเมลไม่มีจริงกับรหัสผิดได้ error เดียวกัน', ...)
test('ผิด 5 ครั้งแล้วรหัสถูกก็ยังถูกพัก และผ่านเมื่อพ้น 15 นาที', ...)
test('session หมดเมื่อ idle เกิน 12 ชม. และเมื่อครบ 7 วันแม้ใช้งานตลอด', ...)
test('ปิดบัญชีหรือตั้งรหัสใหม่แล้ว token เดิมได้ null', ...)
test('รหัส 11 ตัวถูกปฏิเสธ และ DB ไม่มี token ตัวจริง', ...)
test('Origin ผิดถูกปฏิเสธ และ error ภายในคืนแค่ ref ไม่มีข้อความ DB', ...)
```
- [ ] **Step 2:** Run `pnpm test:int auth action` · FAIL → implement → PASS · Commit `feat: staff authentication`

### Task 3: สินค้าและหมวดหมู่

**Files:** Create `src/services/{shop,catalog}.ts`, `src/domain/money.ts` · Test `tests/integration/catalog.test.ts`, `tests/unit/money.test.ts`

**Interfaces — Produces:**
```ts
formatBaht(satang: number): string        // 12000 → '฿120', 12050 → '฿120.50'
parseBaht(text: string): number           // '1,250.5' → 125050; ทศนิยมเกิน 2 ตำแหน่ง throw UserError
getShop(): Promise<Shop>                  // ร้านจาก SHOP_SLUG
updateShop(shopId, i: ShopInput): Promise<void>
type ProductInput = { id?: string; name: string; description: string; categoryId: string | null; variants: { id?: string; name: string; sku: string; priceSatang: number; inStock: boolean }[] }
saveProduct(shopId: string, i: ProductInput): Promise<string>   // แบบที่หายไปจากรายการ: ลบถ้าไม่เคยถูกสั่ง ไม่งั้น retired_at
setProductStatus(shopId: string, id: string, s: ProductStatus): Promise<void>
setInStock(shopId: string, variantId: string, inStock: boolean): Promise<void>
saveCategories(shopId: string, list: { id?: string; name: string }[]): Promise<void>  // ลำดับตาม array; ลบหมวดแล้วสินค้าอยู่ต่อแบบไม่มีหมวด
listStaffProducts(shopId: string): Promise<StaffProduct[]>
type PublicCard = { slug: string; name: string; image: string | null; fromSatang: number; soldOut: boolean; singleVariantId: string | null }
listCards(shopId: string, f: { q?: string; categoryId?: string; page?: number }): Promise<{ cards: PublicCard[]; hasMore: boolean }>  // หน้าละ 24
getPublicProduct(shopId: string, slug: string): Promise<PublicProduct | null>
```
- [ ] **Step 1: เทสต์**
```ts
test('listCards และ getPublicProduct ไม่เห็น draft, archived และแบบที่เลิกขาย', ...)
test('ค้นด้วยชื่อบางส่วนและ SKU เจอ; ค้น "%" ไม่ได้ทุกสินค้า', ...)
test('singleVariantId เป็น null เมื่อมีหลายแบบ และ fromSatang คือราคาต่ำสุดของแบบที่มีของ', ...)
test('เผยแพร่สินค้าที่ไม่มีแบบที่ขายอยู่ไม่ได้', ...)
test('ลบแบบที่เคยถูกสั่ง กลายเป็นเลิกขายและ SKU ใช้ซ้ำไม่ได้', ...)
test('แก้สินค้าของร้านอื่นด้วย id จริงไม่ได้', ...)
```
- [ ] **Step 2:** Run `pnpm test money && pnpm test:int catalog` · FAIL → implement → PASS · Commit `feat: catalog`

### Task 4: รูปสินค้า

**Files:** Create `src/services/images.ts`, `src/app/images/[file]/route.ts` · Test `tests/integration/images.test.ts`

**Interfaces — Produces:**
```ts
addImage(shopId: string, productId: string, bytes: Buffer): Promise<{ id: string; file: string }>  // WebP ด้านยาวไม่เกิน 1600px, ชื่อสุ่ม, เก็บใน UPLOAD_DIR
reorderImages(shopId: string, productId: string, ids: string[]): Promise<void>
removeImage(shopId: string, imageId: string): Promise<void>
```
- [ ] **Step 1: เทสต์**
```ts
test('ไฟล์ข้อความชื่อ .jpg และไฟล์เกิน 10 MB ถูกปฏิเสธ', ...)
test('รูป EXIF orientation 6 ได้ความสูงมากกว่าความกว้าง และไม่เหลือ EXIF', ...)  // Review Focus 3
test('route คืน 404 สำหรับ ../.env และชื่อที่ไม่มีใน DB', ...)
```
- [ ] **Step 2:** Run `pnpm test:int images` · FAIL → implement ด้วย `sharp` (`rotate()` ก่อนย่อ, `limitInputPixels` 50 ล้าน) → PASS · Commit `feat: product images`

### Task 5: สั่งซื้อ แก้ และยกเลิกโดยลูกค้า

**Files:** Create `src/services/orders.ts`, `src/domain/phone.ts`, `src/lib/order-link.ts` · Test `tests/integration/orders.test.ts`, `tests/unit/phone.test.ts`

**Interfaces — Produces:**
```ts
type CartLine = { variantId: string; quantity: number }
type Quote = { lines: { variantId: string; productName: string; variantName: string; image: string | null; priceSatang: number; quantity: number; available: boolean }[]; missing: string[]; itemsSatang: number }
quote(shopId: string, lines: CartLine[]): Promise<Quote>         // รวมบรรทัดซ้ำ; itemsSatang นับเฉพาะที่ available
type Recipient = { name: string; phone: string; address: string; note?: string }
type Seen = { variantId: string; priceSatang: number }[]         // ราคาที่ลูกค้าเห็น
type SubmitResult = { status: 'ok'; orderId: string; number: string; token: string } | { status: 'changed'; quote: Quote }
placeOrder(c: { shopId: string; ip: string }, i: { lines: CartLine[]; seen: Seen; recipient: Recipient; idempotencyKey: string }): Promise<SubmitResult>
editOrder(c: { shopId: string }, i: { orderId: string; token: string; version: number; lines: CartLine[]; seen: Seen; recipient: Recipient }): Promise<SubmitResult>
cancelByCustomer(c: { shopId: string }, i: { orderId: string; token: string; version: number }): Promise<void>
getCustomerOrder(shopId: string, orderId: string, token: string): Promise<CustomerOrder | null>
orderToken(orderId: string, linkVersion: number): string         // HMAC-SHA256(ORDER_LINK_SECRET) base64url; เทียบแบบ timingSafeEqual
normalizePhone(text: string): string                             // → '0812345678'; ผิดรูปแบบ throw UserError
```
ลิงก์คือ `/o/{orderId}/{token}` · เลขออเดอร์ `YYMMDD-XXXX` วันที่ตามเวลาไทย ตัวสุ่ม 4 ตัวจาก `23456789ABCDEFGHJKMNPQRSTVWXYZ` ซ้ำให้สุ่มใหม่ · `placeOrder`, `editOrder` และ `cancelByCustomer` เขียน `order_events` และ `notifications` ใน transaction เดียวกัน · `editOrder` ล็อกแถวออเดอร์ ตรวจ `status='new'` และ `version` แล้ว `version+1`

- [ ] **Step 1: เทสต์**
```ts
test('รับ 081-234-5678, +66812345678, ๐๘๑๒๓๔๕๖๗๘ เป็น 0812345678 และปฏิเสธ 12345', ...)  // Review Focus 2
test('seen ราคาต่ำกว่าจริงได้ changed และไม่มีออเดอร์เกิดขึ้น', ...)
test('ของหมด draft archived เลิกขาย และสินค้าร้านอื่น สั่งไม่ได้', ...)
test('placeOrder พร้อมกันสองครั้ง key เดียวกันได้ออเดอร์เดียวและ token เดียวกัน', ...)
test('key เดิมแต่ข้อมูลต่างกันถูกปฏิเสธ', ...)
test('แก้ชื่อและราคาสินค้าแล้วออเดอร์เก่าไม่เปลี่ยน', ...)
test('แก้ออเดอร์ new: ยอดใหม่ถูก เลขเดิม version เพิ่ม และ event เก็บรายการเดิม', ...)
test('แก้หรือยกเลิกออเดอร์ confirmed ถูกปฏิเสธ และ version เก่าถูกปฏิเสธ', ...)
test('token ผิด หรือ link_version เก่า ได้ null', ...)
test('ครั้งที่ 31 ในชั่วโมงเดียวกันจาก IP เดิมถูกปฏิเสธ', ...)
```
- [ ] **Step 2:** Run `pnpm test phone && pnpm test:int orders` · FAIL → implement → PASS · Commit `feat: customer orders`

### Task 6: จัดการออเดอร์ฝั่งร้าน

**Files:** Create `src/services/order-admin.ts`, `src/domain/order-status.ts` · Test `tests/integration/order-admin.test.ts`

**Interfaces — Produces:**
```ts
type OrderStatus = 'new' | 'confirmed' | 'shipped' | 'cancelled'
canMove(from: OrderStatus, to: OrderStatus): boolean
listOrders(shopId: string, f: { status?: OrderStatus; q?: string; page?: number }): Promise<{ orders: OrderRow[]; hasMore: boolean; newCount: number }>  // q ค้นเลขออเดอร์หรือเบอร์
getOrder(shopId: string, id: string): Promise<StaffOrder | null>       // รวม events และสถานะการแจ้งเตือน
confirmOrder(staff: Staff, i: { id: string; version: number; shippingSatang: number }): Promise<void>
setShipping(staff: Staff, i: { id: string; version: number; shippingSatang: number }): Promise<void>
shipOrder(staff: Staff, i: { id: string; version: number }): Promise<void>
cancelOrder(staff: Staff, i: { id: string; version: number; reason: string }): Promise<void>
getOrderLink(staff: Staff, id: string): Promise<string>
renewOrderLink(staff: Staff, id: string): Promise<string>
```
- [ ] **Step 1: เทสต์**
```ts
test('canMove ตรง spec ทุกคู่', ...)      // new→confirmed, new→cancelled, confirmed→shipped, confirmed→cancelled เท่านั้น
test('ลูกค้าแก้ก่อน แล้วร้านรับเรื่องด้วย version เก่าถูกปฏิเสธ', ...)
test('ร้านรับเรื่องพร้อมกับลูกค้าแก้: สำเร็จฝั่งเดียว', ...)
test('แก้ค่าส่งหลัง shipped ไม่ได้ และยกเลิกโดยไม่มีเหตุผลไม่ได้', ...)
test('ออกลิงก์ใหม่แล้วลิงก์เก่าใช้ไม่ได้', ...)
test('พนักงานร้าน A เปิดออเดอร์ร้าน B ไม่ได้', ...)
```
- [ ] **Step 2:** Run `pnpm test:int order-admin` · FAIL → implement → PASS · Commit `feat: order management`

### Task 7: อีเมลแจ้งเตือนร้าน

**Files:** Create `src/services/notifications.ts`, `src/lib/mailer.ts`, `src/instrumentation.ts` · Test `tests/integration/notifications.test.ts`

**Interfaces — Produces:**
```ts
type Mail = { subject: string; text: string }
type Send = (mail: Mail) => Promise<void>
mailerFromEnv(): Send | null          // SMTP_USER, SMTP_APP_PASSWORD, NOTIFY_TO; ขาดตัวใดได้ null; smtp.gmail.com:465
sendDue(send: Send, now?: Date): Promise<{ sent: number; failed: number }>
retryNotification(staff: Staff, orderId: string): Promise<void>
```
ส่งหลังตอบลูกค้าด้วย `after()` และ `instrumentation.ts` เรียก `sendDue` ทุก 60 วินาที · หยิบงานด้วย `FOR UPDATE SKIP LOCKED` · ลองใหม่หลัง 1, 5, 30, 120 นาที ครบ 5 ครั้งเป็น `failed` · หัวเรื่อง `ออเดอร์ใหม่ {number} ฿{ยอด}` / `ลูกค้าแก้ออเดอร์ {number}` / `ลูกค้ายกเลิกออเดอร์ {number}` · เนื้อหามีเลข ยอด และ `{APP_URL}/admin/orders/{id}`

- [ ] **Step 1: เทสต์**
```ts
test('เนื้อเมลไม่มีชื่อ เบอร์ ที่อยู่ และหมายเหตุของลูกค้า', ...)
test('ส่งไม่ได้: ออเดอร์ยังอยู่ นัดลองใหม่ และครบ 5 ครั้งเป็น failed', ...)
test('sendDue สองตัวพร้อมกันส่งเมลเดียว', ...)
test('last_error ไม่มีรหัสผ่าน SMTP', ...)
```
- [ ] **Step 2:** Run `pnpm test:int notifications` · FAIL → implement → PASS · Commit `feat: order email alerts`

### Task 8: หน้าลูกค้า

**Files:** Create `src/app/(store)/{page,p/[slug],cart,checkout,o/[id]/[token]}`, `src/cart/{store,use-cart}.ts` · Test `tests/unit/cart.test.ts`, `tests/e2e/store.spec.ts`

**Interfaces — Produces:**
```ts
readCart(raw: string | null): CartLine[]      // ข้อมูลเสียได้ []
addLine(lines: CartLine[], variantId: string, qty: number): CartLine[]   // รวมไม่เกิน 99
```
- ก่อนเขียนหน้าจอให้ใช้ skill `frontend-design:frontend-design` กำหนดสี ตัวอักษรไทย และ card หนึ่งแบบ
- ปุ่มตะกร้าอยู่นอกลิงก์ของ card (ห้ามซ้อนปุ่มใน `<a>`) กดแล้วมีข้อความยืนยันที่ screen reader อ่านได้
- ตะกร้าอ่าน `localStorage` ใหม่ก่อนเขียนทุกครั้ง และฟัง event `storage`; ล้างเมื่อสั่งสำเร็จแล้วใช้ `router.replace` ไปหน้าออเดอร์
- "แก้ออเดอร์" เปิดฟอร์มแยกจากตะกร้าปกติ ไม่ทับของที่อยู่ในตะกร้า; "เพิ่มสินค้า" ค้นหาแล้วเลือกได้ในฟอร์มเดียวกัน
- `/o/*` ส่ง `X-Robots-Tag: noindex` และ `Cache-Control: no-store`; ทั้งเว็บมี CSP, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`

- [ ] **Step 1: เทสต์**
```ts
test('readCart("{เสีย") ได้ [] และ addLine 98+5 ได้ 99', ...)
// e2e ที่ 375x812
test('card → ตะกร้า → รายละเอียด → เพิ่ม → สั่ง → เห็นเลขออเดอร์', ...)
test('สินค้าหลายแบบ: ปุ่มบน card พาไปหน้าเลือกแบบ ตะกร้ายังว่าง', ...)
test('แบบในตะกร้าถูกเลิกขาย: หน้าตะกร้าบอกชื่อ/จำนวนที่เอาออกและสั่งต่อได้', ...)  // Review Focus 1
test('ราคาเปลี่ยนระหว่างกรอก: เห็นราคาเก่าและใหม่ ต้องกดยืนยันอีกครั้ง', ...)
test('สั่งแล้วกดย้อนกลับ ตะกร้าว่าง', ...)                                       // Review Focus 4
test('สองแท็บใส่คนละสินค้า ทั้งสองแท็บเห็น 2 รายการ', ...)                         // Review Focus 5
test('แก้จำนวนออเดอร์ new แล้วยอดเปลี่ยน; หลังร้านรับเรื่องปุ่มแก้หายไป', ...)
```
- [ ] **Step 2:** Run `pnpm test cart && pnpm test:e2e store` · FAIL → implement → PASS · ดูภาพหน้าจอที่ 375px และ 1280px · Commit `feat: storefront screens`

### Task 9: หน้าหลังร้าน

**Files:** Create `src/app/admin/{login,orders,orders/[id],products,products/[id],categories,settings}` · Test `tests/e2e/admin.spec.ts`

- หน้าออเดอร์เรียกข้อมูลใหม่ทุก 30 วินาทีเมื่อแท็บแสดงอยู่ และแสดงจำนวนออเดอร์ใหม่ใน title
- ชนกันของ version แสดง "ลูกค้าเพิ่งแก้ออเดอร์นี้ ตรวจรายการล่าสุดแล้วกดรับเรื่องอีกครั้ง" พร้อมโหลดรายการใหม่
- แถบเตือนเมื่อ `mailerFromEnv()` เป็น null และป้าย "แจ้งเตือนไม่สำเร็จ" พร้อมปุ่มลองใหม่

- [ ] **Step 1: เทสต์**
```ts
test('ทุก path ใต้ /admin ยกเว้น login เด้งไป login เมื่อไม่มี session', ...)
test('เพิ่มสินค้าพร้อมรูป → ดูตัวอย่าง → เผยแพร่ → เห็นหน้าร้าน → กดของหมด → สั่งไม่ได้', ...)
test('รับเรื่องพร้อมค่าส่ง → ลูกค้าเห็นยอดรวมใหม่ → ส่งแล้ว', ...)
test('ลูกค้าแก้ขณะร้านเปิดหน้าค้าง: กดรับเรื่องแล้วเห็นข้อความเตือนและรายการใหม่', ...)
```
- [ ] **Step 2:** Run `pnpm test:e2e admin` · FAIL → implement → PASS · Commit `feat: back office screens`

### Task 10: ข้อมูลตัวอย่าง README และตรวจรับ

**Files:** Create `scripts/seed.ts`, `README.md` (ไม่ทำ `Dockerfile` ในรอบนี้)

- [ ] **Step 1:** `pnpm seed` สร้างร้านและสินค้าตัวอย่าง 8 รายการ (มีแบบเดียว หลายแบบ และของหมด) พร้อมรูปที่สร้างเอง ไม่ใช้รูปมีลิขสิทธิ์; รันซ้ำไม่เกิดข้อมูลซ้ำ
- [ ] **Step 2:** README ภาษาไทย: ติดตั้ง, สร้างพนักงาน, วิธีสร้าง Google App Password และใส่ `.env` เอง, สิ่งที่ยังไม่พร้อมสำหรับ production
- [ ] **Step 3:** clone ลงโฟลเดอร์ว่าง ทำตาม README ด้วย Compose project และ port ชั่วคราว แล้วลบเฉพาะของชั่วคราวนั้น · Expected: สั่งซื้อได้
- [ ] **Step 4:** Run `pnpm lint && pnpm typecheck && pnpm test && pnpm test:int && pnpm test:e2e && pnpm build` · Expected: PASS ทั้งหมด แล้วไล่เกณฑ์ตรวจรับ 1-12 ใน spec พร้อมหลักฐานทีละข้อ
- [ ] **Step 5:** ตรวจความปลอดภัยด้วย reviewer ใหม่ (auth, ลิงก์ออเดอร์, รูป, ข้อมูลลูกค้า) แก้ให้จบ · Commit `docs: setup guide and sample data`
- [ ] **Step 6:** เมื่อผู้ใช้ใส่ App Password แล้ว สั่งซื้อจริงหนึ่งครั้งและให้ผู้ใช้ยืนยันว่าเมลเข้ากล่องจดหมาย ไม่ใช่แค่ SMTP รับไป
