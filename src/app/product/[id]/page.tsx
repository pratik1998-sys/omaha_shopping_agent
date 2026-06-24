import { ArrowLeft, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCartButton } from "@/components/product/AddToCartButton";
import { Badge } from "@/components/ui/Badge";
import { getCategoryById, getProductById } from "@/lib/db/products";
import { formatPrice } from "@/lib/utils";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = getProductById(id);
  if (!product) notFound();

  const category = getCategoryById(product.category);

  return (
    <div className="mx-auto min-h-dvh max-w-3xl bg-white px-4 py-6">
      <Link href="/" className="mb-4 inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-red-700">
        <ArrowLeft className="h-4 w-4" /> Back to assistant
      </Link>

      <div className="grid gap-6 sm:grid-cols-2">
        <div className="relative aspect-[3/2] overflow-hidden rounded-xl bg-neutral-100">
          <Image src={product.imageUrl} alt={product.name} fill sizes="(max-width:640px) 100vw, 384px" className="object-cover" />
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5">
            {product.isMarketingFeatured && <Badge tone="featured">Featured</Badge>}
            {product.isBestseller && <Badge tone="bestseller">Bestseller</Badge>}
            {product.isNewArrival && <Badge tone="new">New</Badge>}
            {category && <Badge tone="neutral">{category.name}</Badge>}
          </div>

          <h1 className="text-2xl font-bold text-neutral-900">{product.name}</h1>

          <div className="flex items-center gap-1.5 text-sm text-neutral-500">
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
            <span className="font-medium text-neutral-700">{product.rating.toFixed(1)}</span>
            <span>({product.reviewsCount.toLocaleString()} reviews)</span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-neutral-900">{formatPrice(product.price)}</span>
            {product.originalPrice && (
              <span className="text-base text-neutral-400 line-through">{formatPrice(product.originalPrice)}</span>
            )}
          </div>

          <p className="text-sm leading-relaxed text-neutral-700">{product.longDescription}</p>

          {product.servings && <p className="text-sm text-neutral-500">Serves {product.servings}</p>}

          <div className="pt-2">
            <AddToCartButton product={product} />
          </div>
        </div>
      </div>

      {product.cookingInstructions && (
        <section className="mt-8 rounded-xl border border-neutral-200 p-4">
          <h2 className="mb-1 text-sm font-semibold text-neutral-900">Cooking instructions</h2>
          <p className="text-sm text-neutral-700">{product.cookingInstructions}</p>
        </section>
      )}
    </div>
  );
}
