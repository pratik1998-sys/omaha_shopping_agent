"use client";
import { Check, ShoppingCart } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useStore } from "@/lib/store/useStore";
import type { Product } from "@/lib/types";

export function AddToCartButton({ product }: { product: Product }) {
  const addToCart = useStore((s) => s.addToCart);
  const [added, setAdded] = useState(false);

  return (
    <Button
      onClick={async () => {
        await addToCart(product);
        setAdded(true);
        setTimeout(() => setAdded(false), 1800);
      }}
    >
      {added ? <Check className="h-4 w-4" /> : <ShoppingCart className="h-4 w-4" />}
      {added ? "Added to cart" : "Add to cart"}
    </Button>
  );
}
