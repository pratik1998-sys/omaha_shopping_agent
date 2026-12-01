// LLM client factory — Claude via the org-provided Anthropic-native gateway.
//
// The gateway speaks the Anthropic Messages API, so we use @anthropic-ai/sdk
// unchanged with two overrides:
//   - baseURL    ← ANTHROPIC_BASE_URL  (SDK calls `${baseURL}/v1/messages`)
//   - authToken  ← ANTHROPIC_AUTH_TOKEN  (sent as `Authorization: Bearer <token>`)
// Optional ANTHROPIC_EXTRA_HEADERS (JSON) adds tenant/project routing headers.
//
// SCALABILITY: the rest of the codebase imports `getAnthropic()` / `getModel()`,
// never `new Anthropic(...)` directly. To move to the direct Anthropic API,
// Bedrock, or Vertex later, change only this file. Construction is a lazy
// singleton so env vars are read at first use (works in the Next server runtime
// and in tsx scripts that load .env.local at startup).
import Anthropic from "@anthropic-ai/sdk";

let client: Anthropic | null = null;

const DEFAULT_MODEL = "claude-sonnet-5-5";

/** Model id the gateway expects; override per-instance with ANTHROPIC_MODEL. */
export function getModel(): string {
  return process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;
}

/**
 * Resolve + normalize the gateway base URL. The SDK always appends
 * `/v1/messages`, so a base URL ending in `/v1` (or `/`) produces a doubled
 * `/v1/v1/messages` → 404. We strip a trailing slash and a trailing `/v1` so
 * both `https://host/ica` and `https://host/ica/v1` resolve correctly.
 */
export function getBaseURL(): string {
  const raw = process.env.ANTHROPIC_BASE_URL?.trim();
  if (!raw) {
    throw new Error(
      "ANTHROPIC_BASE_URL is not set. Point it at your gateway root (the SDK calls `${ANTHROPIC_BASE_URL}/v1/messages`).",
    );
  }
  const normalized = raw.replace(/\/+$/, "").replace(/\/v1$/, "");
  if (normalized !== raw) {
    console.warn(`[llm] Normalized ANTHROPIC_BASE_URL "${raw}" → "${normalized}" (SDK appends /v1/messages).`);
  }
  return normalized;
}

function parseExtraHeaders(): Record<string, string> | undefined {
  const raw = process.env.ANTHROPIC_EXTRA_HEADERS?.trim();
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed;
  } catch {
    throw new Error("ANTHROPIC_EXTRA_HEADERS must be valid JSON, e.g. {\"x-tenant\":\"acme\"}");
  }
}

/** Lazily constructed, process-wide singleton Anthropic client for the gateway. */
export function getAnthropic(): Anthropic {
  if (client) return client;

  const baseURL = getBaseURL();
  const authToken = process.env.ANTHROPIC_AUTH_TOKEN?.trim();

  if (!authToken) {
    throw new Error(
      "ANTHROPIC_AUTH_TOKEN is not set. Provide the gateway Bearer token (sent as `Authorization: Bearer <token>`).",
    );
  }

  client = new Anthropic({
    baseURL,
    authToken, // → Authorization: Bearer <token>
    defaultHeaders: parseExtraHeaders(),
    maxRetries: 2,
    // Per-request ceiling so a hung/slow gateway surfaces as a graceful error
    // (the /api/chat route catches it and emits an error event) instead of
    // leaving the chat spinning indefinitely.
    timeout: 60_000,
  });
  return client;
}
