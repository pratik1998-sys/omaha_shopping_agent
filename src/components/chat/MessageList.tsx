"use client";
import { useEffect, useRef } from "react";
import { ProductCard } from "@/components/chat/ProductCard";
import { trace } from "@/lib/debug";
import { useStore, type ChatMessage } from "@/lib/store/useStore";
import { cn } from "@/lib/utils";

/** Minimal markdown: **bold** inline, with `- ` / `1.` lines as list items. */
function renderInline(text: string, keyBase: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={`${keyBase}-${i}`}>{part.slice(2, -2)}</strong>;
    }
    return <span key={`${keyBase}-${i}`}>{part}</span>;
  });
}

function FormattedText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (trimmed === "") return <div key={i} className="h-1" />;
        const bullet = /^[-*]\s+/.test(trimmed);
        const numbered = /^\d+\.\s+/.test(trimmed);
        const body = trimmed.replace(/^[-*]\s+/, "").replace(/^\d+\.\s+/, "");
        if (bullet || numbered) {
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span className="text-red-600">•</span>
              <span>{renderInline(body, `l${i}`)}</span>
            </div>
          );
        }
        return <p key={i}>{renderInline(line, `l${i}`)}</p>;
      })}
    </div>
  );
}

function MessageBubble({ message, streaming }: { message: ChatMessage; streaming: boolean }) {
  const isUser = message.role === "user";
  const showTyping = !isUser && message.content === "" && streaming;
  return (
    <div className={cn("flex flex-col", isUser ? "items-end" : "items-start")}>
      <div
        className={cn(
          "max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
          isUser
            ? "bg-red-700 text-white"
            : message.isError
              ? "bg-red-50 text-red-800 ring-1 ring-red-200"
              : "bg-white text-neutral-800 ring-1 ring-neutral-200",
        )}
      >
        {showTyping ? <TypingDots /> : <FormattedText text={message.content} />}
      </div>

      {message.products && message.products.length > 0 && (
        <div className="mt-2 flex w-full gap-2.5 overflow-x-auto pb-2">
          {message.products.map((p) => (
            <ProductCard key={p.id} product={p} reason={message.productReasons?.[p.id]} />
          ))}
        </div>
      )}
    </div>
  );
}

function TypingDots() {
  return (
    <span className="inline-flex gap-1 py-1">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 animate-bounce rounded-full bg-neutral-400"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </span>
  );
}

function Suggestions({ items }: { items: string[] }) {
  const send = useStore((s) => s.send);
  const isStreaming = useStore((s) => s.isStreaming);
  return (
    <div className="flex flex-wrap gap-2 pt-1">
      {items.map((s) => (
        <button
          key={s}
          disabled={isStreaming}
          onClick={() => send(s)}
          className="rounded-full border border-neutral-300 bg-white px-3 py-1 text-xs text-neutral-700 transition-colors hover:border-red-400 hover:text-red-700 disabled:opacity-50"
        >
          {s}
        </button>
      ))}
    </div>
  );
}

export function MessageList() {
  const messages = useStore((s) => s.messages);
  const isStreaming = useStore((s) => s.isStreaming);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  // Trace the final hop: products painted into the UI.
  const lastMsg = messages[messages.length - 1];
  const renderedProducts = lastMsg?.role === "assistant" ? lastMsg.products?.length ?? 0 : 0;
  useEffect(() => {
    if (renderedProducts > 0) trace("ui", "13. rendered product cards", { count: renderedProducts });
  }, [renderedProducts]);

  const last = messages[messages.length - 1];
  const showSuggestions = !isStreaming && last?.role === "assistant" && last.suggestions && last.suggestions.length > 0;

  return (
    <div className="flex flex-col gap-4 px-4 py-6">
      {messages.map((m) => (
        <MessageBubble key={m.id} message={m} streaming={isStreaming} />
      ))}
      {showSuggestions && <Suggestions items={last.suggestions!} />}
      <div ref={bottomRef} />
    </div>
  );
}
