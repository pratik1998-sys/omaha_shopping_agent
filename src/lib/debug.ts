// Lightweight, gated tracer for following the end-to-end search→products flow.
// Enabled when NEXT_PUBLIC_TRACE === "1" (set in .env.local). Client traces
// (scopes "ui"/"store") appear in the BROWSER console; server traces
// (scopes "api/chat"/"agent"/"tools"/"recommend") appear in the TERMINAL.
// Flip NEXT_PUBLIC_TRACE to "0" (and restart) to silence all of it.

const ENABLED = process.env.NEXT_PUBLIC_TRACE === "1";

export function trace(scope: string, message: string, data?: unknown): void {
  if (!ENABLED) return;
  const tag = `[trace:${scope}]`;
  if (data !== undefined) console.log(tag, message, data);
  else console.log(tag, message);
}
