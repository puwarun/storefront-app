import Link from "next/link";
import { formatBaht } from "@/domain/money";
import type { PublicCard } from "@/services/catalog";
import { CardButton } from "./card-button";
import { Photo } from "./photo";

/** Products standing on a lit shop shelf. With `slide`, a phone shows one row to swipe instead of a tall grid. */
export function Shelf({ cards, eager, slide }: { cards: PublicCard[]; eager?: boolean; slide?: boolean }) {
  const phone = slide && cards.length > 2 ? "auto-cols-[44%] grid-flow-col overflow-x-auto snap-x scroll-px-4 px-4 [scrollbar-width:none]" : "grid-cols-2 px-4";
  return (
    <ul className={`-mx-4 grid gap-y-8 pb-2 sm:mx-0 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-4 ${phone}`}>
      {cards.map((card, i) => <Item key={card.slug} card={card} eager={eager && i < 4} Name={slide ? "h3" : "h2"} />)}
    </ul>
  );
}

/** The name's link is stretched over the item. The button sits above it, never inside it. */
function Item({ card, eager, Name }: { card: PublicCard; eager?: boolean; Name: "h2" | "h3" }) {
  const href = `/p/${card.slug}`;
  return (
    <li className="group relative grid min-w-0 snap-start grid-rows-[auto_auto_1fr_auto]">
      <Photo file={card.image} alt="" small eager={eager} className={`aspect-square w-full ${card.soldOut ? "opacity-60 grayscale" : ""}`} />
      <div className="shelf-board">
        <p className={`ticket ${card.soldOut ? "ticket-out" : ""}`}>
          {!card.singleVariantId && <span className="text-sm font-semibold">เริ่มต้น</span>}{formatBaht(card.fromSatang)}
        </p>
      </div>
      <Name className="px-3 pb-3 pt-6 text-base/6 font-semibold sm:px-4">
        <Link href={href} className="line-clamp-2 break-words after:absolute after:inset-0 group-hover:underline group-hover:decoration-line group-hover:decoration-2 group-hover:underline-offset-4">{card.name}</Link>
      </Name>
      <div className="relative z-10 px-3 sm:px-4">
        {card.soldOut ? (
          <p className="flex min-h-11 items-center font-semibold text-chili">ของหมด</p>
        ) : card.singleVariantId ? (
          <CardButton variantId={card.singleVariantId} name={card.name} />
        ) : (
          <Link href={href} aria-label={`เลือกแบบ ${card.name}`} className="btn btn-quiet w-full px-2">เลือกแบบ</Link>
        )}
      </div>
    </li>
  );
}
