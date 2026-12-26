"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-2xl font-bold">เปิดหน้านี้ไม่สำเร็จ</h1>
      <p className="mt-2">ลองโหลดใหม่อีกครั้ง{error.digest && ` ถ้ายังไม่ได้ แจ้งรหัส ${error.digest} ให้ร้าน`}</p>
      <button className="btn btn-main mt-6" onClick={reset}>โหลดใหม่</button>
    </main>
  );
}
