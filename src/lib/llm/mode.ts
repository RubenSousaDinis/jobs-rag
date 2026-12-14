// The seam for replay (spec §20.3: `LLM_MODE=replay` serves recorded responses through the same code
// path the live client uses). PR 9a built the seam; PR 9b the reader (replay.ts) and the recordings.
//
// The contract a replay reader implements is the one the live client already has: `LlmClient` in
// budget.ts, `messages.create(params, options)`. So a replay call still goes through `callClaude`
// (reserve, send, settle) and through the same validation and mapping as a live answer; only the
// thing behind `messages.create` changes. The recording for a request is found by `recordingKey`,
// so a prompt or schema change makes the old recording miss instead of answering a different
// request.

import { createHash } from "node:crypto";
import type { LlmClient, LlmParams, LlmResponse } from "./budget";

export const LLM_MODES = ["live", "replay"] as const;
export type LlmMode = (typeof LLM_MODES)[number];

/** `LLM_MODE` from the environment: `live` when unset, an error for anything it doesn't know. */
export function llmModeFrom(env: Readonly<Record<string, string | undefined>>): LlmMode {
  const value = env.LLM_MODE?.trim();
  if (!value) return "live";
  if ((LLM_MODES as readonly string[]).includes(value)) return value as LlmMode;
  throw new Error(`LLM_MODE must be one of ${LLM_MODES.join(", ")}; got ${JSON.stringify(value)}`);
}

/** JSON with object keys sorted at every level, so key order never changes a key. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** The key a recording is stored and looked up under: the whole request body, hashed. */
export function recordingKey(params: LlmParams): string {
  return createHash("sha256").update(canonicalJson(params)).digest("hex");
}

/** What the replay reader (replay.ts) is: a client, keyed by `recordingKey`, with no network. */
export type ReplayClient<P extends LlmParams, R extends LlmResponse> = LlmClient<P, R>;
