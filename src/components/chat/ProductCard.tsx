"use client";
import { Star } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useStore } from "@/lib/store/useStore";
import type { Product } from "@/lib/types";
import { cn, formatPrice } from "@/lib/utils";

export function ProductCard({
  product,
  reason,
  className,
}: {
  product: Product;
  reason?: string;
  className?: string;
}) {
  const router = useRouter();
  const addToCart = useStore((s) => s.addToCart);
  const isPersonalized = reason === "personalized";

  return (
    <div className={cn("flex w-44 shrink-0 flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white", className)}>
      <div className="relative h-28 w-full bg-neutral-100">
        <Image src={product.imageUrl} alt={product.name} fill sizes="176px" className="object-cover" />
        <div className="absolute left-1 top-1 flex flex-col items-start gap-1">
          {isPersonalized && <Badge tone="personalized">Picked for you</Badge>}
          {product.isMarketingFeatured && <Badge tone="featured">Featured</Badge>}
          {product.isBestseller && <Badge tone="bestseller">Bestseller</Badge>}
          {product.isNewArrival && <Badge tone="new">New</Badge>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-2.5">
        <h4 className="line-clamp-2 text-sm font-semibold leading-tight text-neutral-900">{product.name}</h4>
        <div className="flex items-center gap-1 text-xs text-neutral-500">
          <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
          <span className="font-medium text-neutral-700">{product.rating.toFixed(1)}</span>
          <span>({product.reviewsCount.toLocaleString()})</span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-sm font-bold text-neutral-900">{formatPrice(product.price)}</span>
          {product.originalPrice && (
            <span className="text-xs text-neutral-400 line-through">{formatPrice(product.originalPrice)}</span>
          )}
        </div>
        <div className="mt-auto flex gap-1.5 pt-1">
          <Button size="sm" className="flex-1" onClick={() => addToCart(product)}>
            Add
          </Button>
          <Button size="sm" variant="outline" onClick={() => router.push(`/product/${product.id}`)}>
            View
          </Button>
        </div>
      </div>
    </div>
  );
}
