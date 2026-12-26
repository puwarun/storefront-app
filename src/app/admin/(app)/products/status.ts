import type { ProductStatus } from "@/services/catalog";

export const STATUS: Record<ProductStatus, string> = { draft: "ร่าง", published: "ขายอยู่", archived: "เก็บแล้ว" };
