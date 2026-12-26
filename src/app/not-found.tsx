import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-2xl font-bold">ไม่พบหน้านี้</h1>
      <p className="mt-2">ลิงก์อาจพิมพ์ไม่ครบ หรือสินค้าเลิกขายแล้ว ถ้าเป็นลิงก์ออเดอร์ ให้ขอลิงก์ใหม่จากร้าน</p>
      <Link className="btn btn-main mt-6" href="/">ดูสินค้าทั้งหมด</Link>
    </main>
  );
}
