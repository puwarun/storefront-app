ALTER TABLE "orders" ADD COLUMN "stock_state" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "stock_error" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "stock_try_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "variants" ADD COLUMN "stock_sku" text;--> statement-breakpoint
ALTER TABLE "variants" ADD COLUMN "stock_unit" text;--> statement-breakpoint
ALTER TABLE "variants" ADD COLUMN "stock_error" text;--> statement-breakpoint
CREATE INDEX "orders_stock_due" ON "orders" USING btree ("stock_try_at") WHERE "orders"."stock_state" in ('taking', 'returning');--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_stock_state" CHECK ("orders"."stock_state" in ('taking', 'taken', 'returning', 'returned'));--> statement-breakpoint
ALTER TABLE "variants" ADD CONSTRAINT "variants_stock_link" CHECK (("variants"."stock_sku" is null) = ("variants"."stock_unit" is null));