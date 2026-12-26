import type { Metadata } from "next";
import { CartView } from "./cart-view";

export const metadata: Metadata = { title: "ตะกร้า" };

export default function CartPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 text-2xl font-bold">ตะกร้า</h1>
      <CartView />
    </div>
  );
}
