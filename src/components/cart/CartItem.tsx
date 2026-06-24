"use client";
import { Trash2 } from "lucide-react";
import Image from "next/image";
import { useStore } from "@/lib/store/useStore";
import type { CartItem as CartItemType } from "@/lib/types";
import { formatPrice } from "@/lib/utils";

export function CartItem({ item }: { item: CartItemType }) {
  const removeFromCart = useStore((s) => s.removeFromCart);
  return (
    <div className="flex gap-3 border-b border-neutral-100 py-3">
      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md bg-neutral-100">
        <Image src={item.product.imageUrl} alt={item.product.name} fill sizes="56px" className="object-cover" />
      </div>
      <div className="flex flex-1 flex-col">
        <span className="line-clamp-2 text-sm font-medium text-neutral-900">{item.product.name}</span>
        <span className="text-xs text-neutral-500">
          {item.quantity} × {formatPrice(item.product.price)}
        </span>
      </div>
      <div className="flex flex-col items-end justify-between">
        <span className="text-sm font-semibold text-neutral-900">{formatPrice(item.product.price * item.quantity)}</span>
        <button
          onClick={() => removeFromCart(item.product.id)}
          className="text-neutral-400 transition-colors hover:text-red-600"
          aria-label={`Remove ${item.product.name}`}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
