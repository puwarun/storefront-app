import type { Metadata } from "next";
import { CheckoutForm } from "./checkout-form";

export const metadata: Metadata = { title: "ข้อมูลจัดส่ง" };

export default function CheckoutPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 text-2xl font-bold">ข้อมูลจัดส่ง</h1>
      <CheckoutForm />
    </div>
  );
}
