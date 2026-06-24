"use client";
import { SendHorizonal } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useStore } from "@/lib/store/useStore";

export function MessageInput() {
  const [value, setValue] = useState("");
  const send = useStore((s) => s.send);
  const isStreaming = useStore((s) => s.isStreaming);

  const submit = () => {
    const text = value.trim();
    if (!text || isStreaming) return;
    setValue("");
    void send(text);
  };

  return (
    <div className="border-t border-neutral-200 bg-white px-4 py-3">
      <div className="flex items-end gap-2">
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={1}
          placeholder="Ask about steaks, seafood, gifts…"
          className="max-h-32 flex-1 resize-none rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500"
        />
        <Button size="icon" onClick={submit} disabled={isStreaming || value.trim() === ""} aria-label="Send">
          <SendHorizonal className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
