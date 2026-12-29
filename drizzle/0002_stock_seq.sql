ALTER TABLE "orders" DROP CONSTRAINT "orders_stock_state";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "stock_seq" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_stock_state" CHECK ("orders"."stock_state" in ('taking', 'taken', 'returning', 'returned', 'stuck'));