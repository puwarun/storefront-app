import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/request";

export default async function AdminPage() {
  await requireStaff();
  redirect("/admin/orders");
}
