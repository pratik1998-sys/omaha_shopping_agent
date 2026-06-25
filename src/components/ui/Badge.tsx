import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

type Tone = "featured" | "bestseller" | "new" | "personalized" | "neutral";

const tones: Record<Tone, string> = {
  featured: "bg-amber-100 text-amber-800",
  bestseller: "bg-red-100 text-red-800",
  new: "bg-emerald-100 text-emerald-800",
  personalized: "bg-indigo-100 text-indigo-800",
  neutral: "bg-neutral-100 text-neutral-600",
};

export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide", tones[tone], className)}>
      {children}
    </span>
  );
}
