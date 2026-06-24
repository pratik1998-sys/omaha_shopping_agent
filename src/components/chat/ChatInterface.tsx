"use client";
import { ShoppingCart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { CartSidebar } from "@/components/cart/CartSidebar";
import { MessageInput } from "@/components/chat/MessageInput";
import { MessageList } from "@/components/chat/MessageList";
import { useStore } from "@/lib/store/useStore";

export function ChatInterface() {
  const router = useRouter();
  const init = useStore((s) => s.init);
  const cartCount = useStore((s) => s.cartCount);
  const setCartOpen = useStore((s) => s.setCartOpen);
  const pendingNav = useStore((s) => s.pendingNav);
  const clearPendingNav = useStore((s) => s.clearPendingNav);

  useEffect(() => {
    void init();
  }, [init]);

  // The agent asked to navigate (product/category/checkout). Give the user a
  // beat to read the confirmation, then route — keeping the chat state intact.
  // NOTE: clear pendingNav *inside* the timeout, not before it. Clearing it
  // synchronously would re-run this effect, whose cleanup would clearTimeout the
  // pending push and cancel the navigation entirely.
  useEffect(() => {
    if (!pendingNav) return;
    const path = pendingNav;
    const t = setTimeout(() => {
      clearPendingNav();
      router.push(path);
    }, 700);
    return () => clearTimeout(t);
  }, [pendingNav, router, clearPendingNav]);

  return (
    <div className="mx-auto flex h-dvh max-w-3xl flex-col bg-neutral-50">
      <header className="flex items-center justify-between border-b border-neutral-200 bg-white px-4 py-3">
        <div>
          <h1 className="text-base font-bold text-neutral-900">Omaha Steaks</h1>
          <p className="text-xs text-neutral-500">Shopping Assistant</p>
        </div>
        <button
          onClick={() => setCartOpen(true)}
          className="relative rounded-full p-2 text-neutral-700 transition-colors hover:bg-neutral-100"
          aria-label="Open cart"
        >
          <ShoppingCart className="h-5 w-5" />
          {cartCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-700 px-1 text-[10px] font-bold text-white">
              {cartCount}
            </span>
          )}
        </button>
      </header>

      <main className="flex-1 overflow-y-auto">
        <MessageList />
      </main>

      <MessageInput />
      <CartSidebar />
    </div>
  );
}
