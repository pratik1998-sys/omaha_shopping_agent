/**
 * LLM gateway connectivity smoke test. Run with: npm run test:llm
 *
 * Loads .env.local, makes a 1-token call through the org gateway, and prints the
 * served model. Verifies baseURL + Bearer auth + model id before the agent is built.
 */
import { join } from "node:path";
import { getAnthropic, getBaseURL, getModel } from "../lib/agent/llm";

// Capture OS-environment values BEFORE loading .env.local. Node's env-file loader
// does NOT override variables already set in the shell — so if these are set,
// they win over .env.local (a common "works in one shell, 404 in another" cause).
const osBaseURL = process.env.ANTHROPIC_BASE_URL;
const osModel = process.env.ANTHROPIC_MODEL;

// Node's built-in .env loader (Node 20.12+). The Next server loads .env.local
// automatically; tsx scripts do not, so we load it here before constructing the client.
const loadEnvFile = (process as unknown as { loadEnvFile?: (p?: string) => void }).loadEnvFile;
try {
  loadEnvFile?.(join(process.cwd(), ".env.local"));
} catch {
  // .env.local missing — getAnthropic() will report which vars are unset.
}

async function main() {
  if (osBaseURL) {
    console.warn(`⚠️  ANTHROPIC_BASE_URL is set in your OS environment ("${osBaseURL}") and OVERRIDES .env.local.`);
    console.warn("    Unset it so .env.local is the single source of truth (PowerShell: Remove-Item Env:ANTHROPIC_BASE_URL).");
  }
  if (osModel) console.warn(`⚠️  ANTHROPIC_MODEL is set in your OS environment ("${osModel}") and OVERRIDES .env.local.`);

  const model = getModel();
  const baseURL = getBaseURL();
  console.log(`Resolved base URL: ${baseURL}`);
  console.log(`Target endpoint:   ${baseURL}/v1/messages`);
  console.log(`Pinging gateway with model "${model}"…`);
  const anthropic = getAnthropic();

  const res = await anthropic.messages.create({
    model,
    max_tokens: 16,
    messages: [{ role: "user", content: "Reply with exactly: pong" }],
  });

  const text = res.content
    .filter((b): b is Extract<typeof b, { type: "text" }> => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();

  console.log(`✅ Gateway reachable. Served model: ${res.model}`);
  console.log(`   Reply: ${text || "(no text block)"}`);
  console.log(`   Tokens: in=${res.usage.input_tokens} out=${res.usage.output_tokens}`);
}

main().catch((err: unknown) => {
  const status = (err as { status?: number })?.status;
  const message = err instanceof Error ? err.message : String(err);
  console.error(`\n❌ Gateway call failed: ${message}`);
  if (status === 401 || status === 403) {
    console.error("   → Auth rejected. Check ANTHROPIC_AUTH_TOKEN (and that ANTHROPIC_API_KEY is unset).");
  } else if (status === 404) {
    console.error("   → Not found. Check ANTHROPIC_BASE_URL path and that ANTHROPIC_MODEL is a valid id on this gateway.");
  } else if (!status) {
    console.error("   → No HTTP status. Likely a wrong/unreachable ANTHROPIC_BASE_URL or network/DNS issue.");
  }
  process.exit(1);
});
