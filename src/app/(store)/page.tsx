import { ListBulletsIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { CardButton } from "@/components/card-button";
import { Photo } from "@/components/photo";
import { formatBaht } from "@/domain/money";
import { isUuid } from "@/lib/ids";
import { listCards, listCategories, type PublicCard } from "@/services/catalog";
import { getShop } from "@/services/shop";

type Search = { q?: string | string[]; c?: string | string[]; page?: string | string[] };
const one = (value?: string | string[]) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function HomePage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const q = one(params.q).slice(0, 100);
  const c = isUuid(one(params.c)) ? one(params.c) : "";
  const page = Math.min(1000, Math.max(1, Number.parseInt(one(params.page)) || 1));
  const { id } = await getShop();
  const [{ cards, hasMore }, categories] = await Promise.all([listCards(id, { q, categoryId: c || undefined, page }), listCategories(id)]);
  const href = (next: { q?: string; c?: string; page?: number }) => {
    const query = new URLSearchParams(Object.entries({ q, c, ...next }).filter(([, v]) => v && v !== 1).map(([k, v]) => [k, String(v)]));
    return query.size ? `/?${query}` : "/";
  };

  return (
    <>
      <h1 className="sr-only">สินค้าทั้งหมด</h1>
      <form action="/" className="flex max-w-xl gap-2" role="search">
        <input className="field" type="search" name="q" defaultValue={q} maxLength={100} placeholder="ชื่อสินค้าหรือรหัส" aria-label="ค้นหาสินค้า" />
        {c && <input type="hidden" name="c" value={c} />}
        <button className="btn btn-main" aria-label="ค้นหา"><MagnifyingGlassIcon size={20} weight="bold" aria-hidden /></button>
      </form>
      {categories.length > 0 && (
        <nav aria-label="หมวดหมู่" className="-mx-4 mt-4 flex gap-1 overflow-x-auto px-4 pb-1">
          {[{ id: "", name: "ทั้งหมด" }, ...categories].map((category) => (
            <Link key={category.id} href={href({ c: category.id })} aria-current={category.id === c ? "page" : undefined}
              className="flex min-h-11 shrink-0 items-center border-b-4 border-transparent px-3 font-semibold hover:border-line aria-[current]:border-tag">
              {category.name}
            </Link>
          ))}
        </nav>
      )}

      {cards.length === 0 ? (
        <div className="py-16">
          <p className="text-xl font-semibold">{q || c ? "ไม่พบสินค้าที่ค้นหา" : "ร้านยังไม่ได้ลงสินค้า"}</p>
          {(q || c) && <Link href="/" className="btn btn-quiet mt-4">ดูสินค้าทั้งหมด</Link>}
        </div>
      ) : (
        <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
          {cards.map((card, i) => <li key={card.slug}><Card card={card} eager={i < 4} /></li>)}
        </ul>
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

/** The name's link is stretched over the card. The button sits above it, never inside it. */
function Card({ card, eager }: { card: PublicCard; eager: boolean }) {
  const href = `/p/${card.slug}`;
  return (
    <article className="relative">
      <div className="relative">
        <Photo file={card.image} alt="" small eager={eager} className={`aspect-square w-full rounded-sm ${card.soldOut ? "opacity-60" : ""}`} />
        <p className="absolute -bottom-3 -left-1 text-base sm:text-lg">
          <span className={`price-tag ${card.soldOut ? "price-tag-out" : ""}`}>
            {!card.singleVariantId && <span className="text-sm font-semibold">เริ่มต้น </span>}{formatBaht(card.fromSatang)}
          </span>
        </p>
      </div>
      <div className="mt-5 flex items-start gap-2">
        <h2 className="min-w-0 flex-1 font-semibold">
          <Link href={href} className="line-clamp-2 break-words after:absolute after:inset-0">{card.name}</Link>
        </h2>
        <div className="relative z-10">
          {card.soldOut ? (
            <span className="font-semibold text-chili">ของหมด</span>
          ) : card.singleVariantId ? (
            <CardButton variantId={card.singleVariantId} name={card.name} />
          ) : (
            <Link href={href} aria-label={`เลือกแบบ ${card.name}`} className="flex size-12 items-center justify-center rounded-md border border-ink bg-white hover:bg-tile">
              <ListBulletsIcon size={24} aria-hidden />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
