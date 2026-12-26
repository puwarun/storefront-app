import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ProductView } from "@/components/product-view";
import { getPublicProduct } from "@/services/catalog";
import { getShop } from "@/services/shop";

type Props = { params: Promise<{ slug: string }> };
const load = cache(async (slug: string) => getPublicProduct((await getShop()).id, slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await load((await params).slug);
  return product ? { title: product.name, description: product.description.slice(0, 160) } : {};
}

export default async function ProductPage({ params }: Props) {
  const product = await load((await params).slug);
  if (!product) notFound();
  return <ProductView product={product} />;
}
