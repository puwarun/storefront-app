export type OrderStatus = "new" | "confirmed" | "shipped" | "cancelled";

const NEXT: Record<OrderStatus, OrderStatus[]> = { new: ["confirmed", "cancelled"], confirmed: ["shipped", "cancelled"], shipped: [], cancelled: [] };

export const canMove = (from: OrderStatus, to: OrderStatus): boolean => NEXT[from].includes(to);

export const STATUS_LABEL: Record<OrderStatus, string> = { new: "รอร้านรับเรื่อง", confirmed: "ร้านรับเรื่องแล้ว", shipped: "ส่งแล้ว", cancelled: "ยกเลิก" };
