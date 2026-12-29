import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { Shelf } from "@/components/shelf";
import { isUuid } from "@/lib/ids";
import { listCards, listCategories } from "@/services/catalog";
import { getShop } from "@/services/shop";

type Search = { q?: string | string[]; c?: string | string[]; page?: string | string[] };
const one = (value?: string | string[]) => (Array.isArray(value) ? value[0] : value) ?? "";
/** Products without a category, as an address can name them. */
const OTHERS = { id: "none", name: "อื่นๆ" };
const PER_SHELF = 8;
const toFilter = (c: string) => (c === OTHERS.id ? null : c || undefined);

export default async function HomePage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const q = one(params.q).slice(0, 100);
  const c = isUuid(one(params.c)) || one(params.c) === OTHERS.id ? one(params.c) : "";
  const page = Math.min(1000, Math.max(1, Number.parseInt(one(params.page)) || 1));
  const { id } = await getShop();
  const categories = await listCategories(id);
  const front = !q && !c && page === 1 && categories.length > 0;
  const shelves = front
    ? (await Promise.all([...categories, OTHERS].map(async (category) => ({ category, ...(await listCards(id, { categoryId: toFilter(category.id), limit: PER_SHELF })) })))).filter((s) => s.cards.length > 0)
    : [];
  const { cards, hasMore } = front ? { cards: [], hasMore: false } : await listCards(id, { q, categoryId: toFilter(c), page });
  const href = (next: { q?: string; c?: string; page?: number }) => {
    const query = new URLSearchParams(Object.entries({ q, c, ...next }).filter(([, v]) => v && v !== 1).map(([k, v]) => [k, String(v)]));
    return query.size ? `/?${query}` : "/";
  };
  const title = [...categories, OTHERS].find((category) => category.id === c)?.name;

  return (
    <>
      <div className="grid gap-4 md:grid-cols-[1fr_26rem] md:items-end md:gap-12">
        <h1 className="min-w-0 break-words text-[1.75rem] font-bold md:text-5xl/tight">
          {q ? `ผลค้นหา “${q}”` : title ?? <><span className="inline-block">หยิบใส่ตะกร้า</span> <span className="inline-block">แล้วรอร้านติดต่อกลับ</span></>}
        </h1>
        <form action="/" className="raised flex rounded-xl bg-white" role="search">
          <input className="min-h-13 min-w-0 flex-1 rounded-xl bg-transparent pl-4 placeholder:text-soft" type="search" name="q" defaultValue={q} maxLength={100} placeholder="ชื่อสินค้าหรือรหัส" aria-label="ค้นหาสินค้า" />
          {c && <input type="hidden" name="c" value={c} />}
          <button className="flex w-13 items-center justify-center rounded-xl" aria-label="ค้นหา"><MagnifyingGlassIcon size={22} weight="bold" aria-hidden /></button>
        </form>
      </div>
      {categories.length > 0 && (
        <nav aria-label="หมวดหมู่" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 py-2 [scrollbar-width:none] md:mt-6">
          {[{ id: "", name: "ทั้งหมด" }, ...categories].map((category) => (
            <Link key={category.id} href={href({ c: category.id })} aria-current={category.id === c ? "page" : undefined}
              className="raised flex min-h-11 shrink-0 items-center rounded-full bg-white px-4 font-semibold hover:bg-tile aria-[current]:bg-ink aria-[current]:text-white">
              {category.name}
            </Link>
          ))}
        </nav>
      )}

      {shelves.map(({ category, cards, hasMore }, i) => (
        <section key={category.id} aria-labelledby={`shelf-${category.id}`} className="mt-6 md:mt-12">
          <div className="mb-3 flex items-baseline justify-between gap-4">
            <h2 id={`shelf-${category.id}`} className="min-w-0 break-words text-xl font-bold md:text-2xl">{category.name}</h2>
            {hasMore && <Link href={href({ c: category.id })} aria-label={`ดูทั้งหมด ${category.name}`} className="link flex min-h-11 shrink-0 items-center font-semibold">ดูทั้งหมด</Link>}
          </div>
          <Shelf cards={cards} eager={i === 0} slide />
        </section>
      ))}

      {!front && cards.length > 0 && <div className="mt-6"><Shelf cards={cards} eager /></div>}
      {(front ? shelves : cards).length === 0 && (
        <div className="py-16">
          <p className="text-xl font-semibold">{q || c ? "ไม่พบสินค้าที่ค้นหา" : "ร้านยังไม่ได้ลงสินค้า"}</p>
          {(q || c) && <Link href="/" className="btn btn-quiet mt-4">ดูสินค้าทั้งหมด</Link>}
        </div>
      )}

      {(page > 1 || hasMore) && (
        <nav aria-label="หน้า" className="mt-10 flex justify-between">
          {page > 1 ? <Link className="btn btn-quiet" href={href({ page: page - 1 })}>หน้าก่อน</Link> : <span />}
          {hasMore && <Link className="btn btn-quiet" href={href({ page: page + 1 })}>หน้าถัดไป</Link>}
        </nav>
      )}
    </>
  );
}
