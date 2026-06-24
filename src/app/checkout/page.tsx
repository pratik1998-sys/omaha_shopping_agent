"use client";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CartItem } from "@/components/cart/CartItem";
import { Button } from "@/components/ui/Button";
import { useStore } from "@/lib/store/useStore";
import { formatPrice } from "@/lib/utils";

export default function CheckoutPage() {
  const init = useStore((s) => s.init);
  const cart = useStore((s) => s.cart);
  const total = useStore((s) => s.cartTotal);
  const count = useStore((s) => s.cartCount);
  const [placed, setPlaced] = useState(false);

  useEffect(() => {
    void init();
  }, [init]);

  if (placed) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-3xl flex-col items-center justify-center gap-3 bg-white px-4 text-center">
        <CheckCircle2 className="h-12 w-12 text-emerald-500" />
        <h1 className="text-2xl font-bold text-neutral-900">Order placed!</h1>
        <p className="text-sm text-neutral-600">This is a POC demo — no payment was processed.</p>
        <Link href="/" className="mt-2 text-sm font-medium text-red-700 hover:underline">
          Back to assistant
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-dvh max-w-2xl bg-white px-4 py-6">
      <Link href="/" className="mb-4 inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-red-700">
        <ArrowLeft className="h-4 w-4" /> Back to assistant
      </Link>

      <h1 className="mb-4 text-2xl font-bold text-neutral-900">Checkout</h1>

      {cart.length === 0 ? (
        <p className="text-sm text-neutral-500">
          Your cart is empty.{" "}
          <Link href="/" className="font-medium text-red-700 hover:underline">
            Ask the assistant for recommendations.
          </Link>
        </p>
      ) : (
        <>
          <div className="rounded-xl border border-neutral-200 px-4">
            {cart.map((item) => (
              <CartItem key={item.product.id} item={item} />
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between">
            <span className="text-sm text-neutral-600">{count} item{count === 1 ? "" : "s"}</span>
            <span className="text-xl font-bold text-neutral-900">{formatPrice(total)}</span>
          </div>

          <Button className="mt-4 w-full" onClick={() => setPlaced(true)}>
            Place order (demo)
          </Button>
        </>
      )}
    </div>
  );
}
