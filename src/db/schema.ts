import { sql } from "drizzle-orm";
import {
  boolean, check, foreignKey, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at("created_at").notNull().defaultNow();

export const productStatus = pgEnum("product_status", ["draft", "published", "archived"]);
export const orderStatus = pgEnum("order_status", ["new", "confirmed", "shipped", "cancelled"]);
export const eventKind = pgEnum("order_event_kind", ["placed", "edited", "confirmed", "shipping_changed", "shipped", "cancelled", "link_renewed"]);
export const notificationKind = pgEnum("notification_kind", ["new", "edited", "cancelled"]);
export const notificationStatus = pgEnum("notification_status", ["pending", "sent", "failed"]);

export const shops = pgTable("shops", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  logoImage: text("logo_image"),
  phone: text("phone").notNull().default(""),
  lineId: text("line_id").notNull().default(""),
  afterOrderText: text("after_order_text").notNull().default(""),
  createdAt: createdAt(),
});

const shopId = () => uuid("shop_id").notNull().references(() => shops.id);

export const users = pgTable(
  "users",
  {
    id: id(),
    shopId: shopId(),
    email: text("email").notNull().unique(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    disabledAt: at("disabled_at"),
    createdAt: createdAt(),
  },
  (t) => [unique("users_shop_id_id").on(t.shopId, t.id)],
);

// The shop comes from the user, so sessions do not repeat it.
export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  lastSeenAt: at("last_seen_at").notNull(),
  expiresAt: at("expires_at").notNull(),
});

export const loginAttempts = pgTable(
  "login_attempts",
  { id: id(), email: text("email").notNull(), ip: text("ip"), succeeded: boolean("succeeded").notNull(), at: at("at").notNull() },
  (t) => [index("login_attempts_email_at").on(t.email, t.at), index("login_attempts_ip_at").on(t.ip, t.at)],
);

export const categories = pgTable(
  "categories",
  { id: id(), shopId: shopId(), name: text("name").notNull(), position: integer("position").notNull() },
  (t) => [unique("categories_shop_id_id").on(t.shopId, t.id)],
);

export const products = pgTable(
  "products",
  {
    id: id(),
    shopId: shopId(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description").notNull().default(""),
    categoryId: uuid("category_id"),
    status: productStatus("status").notNull().default("draft"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("products_shop_id_id").on(t.shopId, t.id),
    unique("products_shop_id_slug").on(t.shopId, t.slug),
    foreignKey({ name: "products_category_fk", columns: [t.shopId, t.categoryId], foreignColumns: [categories.shopId, categories.id] }),
  ],
);

export const productImages = pgTable(
  "product_images",
  {
    id: id(),
    shopId: shopId(),
    productId: uuid("product_id").notNull(),
    file: text("file").notNull().unique(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [
    index("product_images_product").on(t.shopId, t.productId),
    foreignKey({ name: "product_images_product_fk", columns: [t.shopId, t.productId], foreignColumns: [products.shopId, products.id] }),
  ],
);

export const variants = pgTable(
  "variants",
  {
    id: id(),
    shopId: shopId(),
    productId: uuid("product_id").notNull(),
    name: text("name").notNull(),
    sku: text("sku").notNull(),
    priceSatang: integer("price_satang").notNull(),
    inStock: boolean("in_stock").notNull().default(true),
    retiredAt: at("retired_at"),
    position: integer("position").notNull(),
    /** The item and unit in stock-app. When set, inStock follows stock-app instead of the staff. */
    stockSku: text("stock_sku"),
    stockUnit: text("stock_unit"),
    stockError: text("stock_error"),
  },
  (t) => [
    unique("variants_shop_id_id").on(t.shopId, t.id),
    unique("variants_shop_id_sku").on(t.shopId, t.sku),
    index("variants_product").on(t.shopId, t.productId),
    foreignKey({ name: "variants_product_fk", columns: [t.shopId, t.productId], foreignColumns: [products.shopId, products.id] }),
    check("variants_price", sql`${t.priceSatang} >= 0`),
    check("variants_stock_link", sql`(${t.stockSku} is null) = (${t.stockUnit} is null)`),
  ],
);

export type StockState = "taking" | "taken" | "returning" | "returned" | "stuck";
export const orders = pgTable(
  "orders",
  {
    id: id(),
    shopId: shopId(),
    number: text("number").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    payloadHash: text("payload_hash").notNull(),
    status: orderStatus("status").notNull().default("new"),
    version: integer("version").notNull().default(1),
    linkVersion: integer("link_version").notNull().default(1),
    recipientName: text("recipient_name").notNull(),
    phone: text("phone").notNull(),
    address: text("address").notNull(),
    note: text("note").notNull().default(""),
    shippingSatang: integer("shipping_satang").notNull().default(0),
    placedAt: at("placed_at").notNull().defaultNow(),
    /** What this order holds in stock-app. "taking" is saved before asking, so a lost answer is always followed up. "stuck" needs a person. */
    stockState: text("stock_state").$type<StockState>(),
    /** Rises with every request about this order, so stock-app can refuse one that arrives late. */
    stockSeq: integer("stock_seq").notNull().default(0),
    stockError: text("stock_error"),
    stockTryAt: at("stock_try_at"),
  },
  (t) => [
    unique("orders_shop_id_id").on(t.shopId, t.id),
    unique("orders_shop_id_number").on(t.shopId, t.number),
    unique("orders_shop_id_key").on(t.shopId, t.idempotencyKey),
    index("orders_list").on(t.shopId, t.status, t.placedAt),
    check("orders_shipping", sql`${t.shippingSatang} >= 0`),
    check("orders_stock_state", sql`${t.stockState} in ('taking', 'taken', 'returning', 'returned', 'stuck')`),
    index("orders_stock_due").on(t.stockTryAt).where(sql`${t.stockState} in ('taking', 'returning')`),
  ],
);

/** Name, SKU and price are copies from the moment of ordering. */
export const orderItems = pgTable(
  "order_items",
  {
    id: id(),
    shopId: shopId(),
    orderId: uuid("order_id").notNull(),
    variantId: uuid("variant_id").notNull(),
    productName: text("product_name").notNull(),
    variantName: text("variant_name").notNull(),
    sku: text("sku").notNull(),
    priceSatang: integer("price_satang").notNull(),
    quantity: integer("quantity").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [
    index("order_items_order").on(t.shopId, t.orderId),
    index("order_items_variant").on(t.shopId, t.variantId),
    foreignKey({ name: "order_items_order_fk", columns: [t.shopId, t.orderId], foreignColumns: [orders.shopId, orders.id] }),
    foreignKey({ name: "order_items_variant_fk", columns: [t.shopId, t.variantId], foreignColumns: [variants.shopId, variants.id] }),
    check("order_items_price", sql`${t.priceSatang} >= 0`),
    check("order_items_quantity", sql`${t.quantity} between 1 and 99`),
  ],
);

export const orderEvents = pgTable(
  "order_events",
  {
    id: id(),
    shopId: shopId(),
    orderId: uuid("order_id").notNull(),
    kind: eventKind("kind").notNull(),
    /** Null means the customer did it. */
    actorUserId: uuid("actor_user_id"),
    detail: jsonb("detail").notNull().default({}),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [
    index("order_events_order").on(t.shopId, t.orderId),
    foreignKey({ name: "order_events_order_fk", columns: [t.shopId, t.orderId], foreignColumns: [orders.shopId, orders.id] }),
    foreignKey({ name: "order_events_actor_fk", columns: [t.shopId, t.actorUserId], foreignColumns: [users.shopId, users.id] }),
  ],
);

export const orderAttempts = pgTable(
  "order_attempts",
  { id: id(), shopId: shopId(), ip: text("ip").notNull(), at: at("at").notNull() },
  (t) => [index("order_attempts_ip_at").on(t.shopId, t.ip, t.at)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    shopId: shopId(),
    orderId: uuid("order_id").notNull(),
    kind: notificationKind("kind").notNull(),
    status: notificationStatus("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: at("next_attempt_at").notNull().defaultNow(),
    lastError: text("last_error"),
    createdAt: createdAt(),
  },
  (t) => [
    index("notifications_due").on(t.status, t.nextAttemptAt),
    index("notifications_order").on(t.shopId, t.orderId),
    foreignKey({ name: "notifications_order_fk", columns: [t.shopId, t.orderId], foreignColumns: [orders.shopId, orders.id] }),
  ],
);
