import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { thaiTime } from "@/components/order-parts";
import { formatBaht } from "@/domain/money";
import { STATUS_LABEL, type OrderStatus } from "@/domain/order-status";
import { requireStaff } from "@/lib/request";
import { listOrders } from "@/services/order-admin";
import { AutoRefresh } from "./auto-refresh";

type Search = { s?: string | string[]; q?: string | string[]; page?: string | string[] };
const one = (value?: string | string[]) => (Array.isArray(value) ? value[0] : value) ?? "";

function readSearch(params: Search) {
  const status = one(params.s);
  return {
    status: Object.hasOwn(STATUS_LABEL, status) ? (status as OrderStatus) : undefined,
    q: one(params.q).slice(0, 100),
    page: Math.min(10_000, Math.max(1, Number.parseInt(one(params.page)) || 1)),
  };
}
// Primitive arguments, so the title and the page share one query.
const load = cache((shopId: string, status: OrderStatus | undefined, q: string, page: number) => listOrders(shopId, { status, q, page }));

export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }): Promise<Metadata> {
  const { shopId } = await requireStaff();
  const { status, q, page } = readSearch(await searchParams);
  const { newCount } = await load(shopId, status, q, page);
  return { title: newCount ? `(${newCount}) ออเดอร์` : "ออเดอร์" };
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { shopId } = await requireStaff();
  const { status, q, page } = readSearch(await searchParams);
  const { orders, hasMore, newCount } = await load(shopId, status, q, page);
  const href = (next: { s?: string; page?: number }) => {
    const query = new URLSearchParams(Object.entries({ s: status, q, ...next }).filter(([, v]) => v && v !== 1).map(([k, v]) => [k, String(v)]));
    return query.size ? `/admin/orders?${query}` : "/admin/orders";
  };

  return (
    <>
      <AutoRefresh />
      <h1 className="text-2xl font-bold">ออเดอร์</h1>
      <form action="/admin/orders" role="search" className="mt-4 flex max-w-md gap-2">
        {status && <input type="hidden" name="s" value={status} />}
        <input className="field" type="search" name="q" defaultValue={q} maxLength={100} placeholder="เลขออเดอร์หรือเบอร์โทร" aria-label="ค้นหาออเดอร์" />
        <button className="btn btn-quiet shrink-0">ค้นหา</button>
      </form>
      <nav aria-label="สถานะ" className="-mx-4 mt-3 flex overflow-x-auto px-4">
        {[["", "ทั้งหมด"] as const, ...Object.entries(STATUS_LABEL)].map(([value, label]) => (
          <Link key={value} href={href({ s: value })} aria-current={value === (status ?? "") ? "page" : undefined}
            className="flex min-h-11 shrink-0 items-center border-b-4 border-transparent px-3 font-semibold hover:border-line aria-[current]:border-tag">
            {label}{value === "new" && newCount > 0 && ` (${newCount})`}
          </Link>
        ))}
      </nav>
      {orders.length === 0 ? (
        <p className="py-12 text-lg">{q || status ? "ไม่พบออเดอร์ที่ค้นหา" : "ยังไม่มีออเดอร์ เมื่อลูกค้าสั่งจะขึ้นที่นี่"}</p>
      ) : (
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/admin/orders/${o.id}`} className="grid grid-cols-[1fr_auto] gap-x-4 px-2 py-3 hover:bg-tile sm:grid-cols-[10rem_1fr_10rem_7rem]">
                <span className="font-bold tabular-nums">{o.number}</span>
                <span className="order-3 min-w-0 sm:order-none">
                  <span className="block truncate">{o.recipientName}</span>
                  <span className="text-soft">{o.pieces} ชิ้น, {thaiTime(o.placedAt)}</span>
                  {o.alertFailed && <span className="block font-semibold text-chili">แจ้งเตือนไม่สำเร็จ</span>}
                  {o.stockStuck && <span className="block font-semibold text-chili">ยังไม่ได้คืนสต๊อก</span>}
                </span>
                <span className="order-4 self-start justify-self-end sm:order-none sm:justify-self-start"><Status status={o.status} /></span>
                <span className="text-right font-bold tabular-nums">{formatBaht(o.totalSatang)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <nav aria-label="หน้า" className="mt-6 flex justify-between">
        {page > 1 ? <Link className="btn btn-quiet" href={href({ page: page - 1 })}>หน้าก่อน</Link> : <span />}
        {hasMore && <Link className="btn btn-quiet" href={href({ page: page + 1 })}>หน้าถัดไป</Link>}
      </nav>
    </>
  );
}

function Status({ status }: { status: OrderStatus }) {
  const style = { new: "bg-tag text-ink", confirmed: "bg-tile text-ink", shipped: "text-leaf", cancelled: "text-soft line-through" }[status];
  return <span className={`inline-block rounded-sm px-2 font-semibold ${style}`}>{STATUS_LABEL[status]}</span>;
}
