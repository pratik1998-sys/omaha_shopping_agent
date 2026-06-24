"use client";
import { ShoppingCart, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { CartItem } from "@/components/cart/CartItem";
import { Button } from "@/components/ui/Button";
import { useStore } from "@/lib/store/useStore";
import { cn, formatPrice } from "@/lib/utils";

export function CartSidebar() {
  const router = useRouter();
  const open = useStore((s) => s.cartOpen);
  const setOpen = useStore((s) => s.setCartOpen);
  const cart = useStore((s) => s.cart);
  const total = useStore((s) => s.cartTotal);
  const count = useStore((s) => s.cartCount);

  return (
    <>
      {/* Overlay */}
      <div
        className={cn(
          "fixed inset-0 z-40 bg-black/30 transition-opacity",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={() => setOpen(false)}
        aria-hidden
      />
      {/* Drawer */}
      <aside
        className={cn(
          "fixed right-0 top-0 z-50 flex h-full w-80 max-w-[90vw] flex-col bg-white shadow-xl transition-transform",
          open ? "translate-x-0" : "translate-x-full",
        )}
      >
        <header className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
          <div className="flex items-center gap-2 font-semibold text-neutral-900">
            <ShoppingCart className="h-5 w-5" />
            Your Cart {count > 0 && <span className="text-sm font-normal text-neutral-500">({count})</span>}
          </div>
          <button onClick={() => setOpen(false)} className="text-neutral-400 hover:text-neutral-700" aria-label="Close cart">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-4">
          {cart.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-neutral-400">
              <ShoppingCart className="h-8 w-8" />
              <p>Your cart is empty.</p>
              <p>Ask the assistant for recommendations!</p>
            </div>
          ) : (
            cart.map((item) => <CartItem key={item.product.id} item={item} />)
          )}
        </div>

        {cart.length > 0 && (
          <footer className="border-t border-neutral-200 px-4 py-4">
            <div className="mb-3 flex items-center justify-between text-sm">
              <span className="text-neutral-600">Subtotal</span>
              <span className="text-lg font-bold text-neutral-900">{formatPrice(total)}</span>
            </div>
            <Button
              className="w-full"
              onClick={() => {
                setOpen(false);
                router.push("/checkout");
              }}
            >
              Checkout
            </Button>
          </footer>
        )}
      </aside>
    </>
  );
}
