// The only file that loads the Anthropic SDK (eslint.config.mjs). PR 9b, lesson 10. Only budget.ts
// may import it, and budget.ts hands the client out only as an `LlmClient`, whose one method every
// caller reaches through `callClaude` (reserve, send, settle).
//
// SDK options, from the claude-api reference and the SDK's own client.d.ts (@anthropic-ai/sdk
// 1.20.0, read 2026-12-13), each set explicitly so the environment can't change it:
//   - apiKey: passed in, read by the caller from ANTHROPIC_API_KEY. With an explicit key the SDK
//     looks for no other credential (no `ant auth` profile on disk, no ANTHROPIC_AUTH_TOKEN).
//   - baseURL: fixed. Otherwise ANTHROPIC_BASE_URL could send the key to another host.
//   - timeout: per attempt, in milliseconds. The caller's AbortSignal is the real deadline (the
//     parse aborts at 2.5 s counted from before the reservation); this is the backstop. Both are
//     timed in client-from-env.test.ts.
//   - maxRetries: 0, here and on every request (budget.ts). The SDK retries timeouts, 429s and 5xx
//     twice by default, and a retried timeout can be billed twice under one reservation.
//   - logLevel "off" and a logger that drops everything: at ANTHROPIC_LOG=debug the SDK logs each
//     request's options, the body included, and a search sentence must never reach a log
//     (spec §11). client-from-env.test.ts proves it with a marker string.
//   - openTelemetry false: with a tracer provider registered, the SDK emits spans, and its content
//     mode can copy message text into them. anthropic.test.ts registers a fake provider and shows
//     a plain client starts a span and this one none.
//
// Two endpoints and one helper (PR 10b):
//   - A request that carries `betas` (the CV answer: server-side-fallback-2026-07-01 with
//     `fallbacks: "default"`) goes through `client.beta.messages.create`, the only one whose types
//     know `fallbacks`; the SDK sends `betas` as the anthropic-beta header, not in the body.
//     Everything else (the parse, the CV profile) goes through `client.messages.create`.
//   - The SDK's non-streaming long-request check ("Streaming is required") runs only when no
//     timeout is set (resources/beta/messages/messages.js), and this client always sets one.
//   - `retrieveModelInfo` reads a model's `allowed_fallback_models` from the beta models endpoint.
//     It sends no message and costs nothing, so it does not go through `callClaude`. A lint rule
//     keeps it out of src/ (eslint.config.mjs, proved in src/lib/llm/eslint.test.ts): only the
//     measurement script calls it.

import Anthropic from "@anthropic-ai/sdk";
import type { LlmClient, LlmParams, LlmRequestOptions, LlmResponse } from "./budget";

export const ANTHROPIC_BASE_URL = "https://api.anthropic.com";

export interface AnthropicClientOptions {
  apiKey: string;
  timeoutMs: number;
  /** Tests only: a fake fetch, so no test reaches the network. */
  fetch?: typeof fetch;
}

const silent = { debug() {}, info() {}, warn() {}, error() {} };

/** The SDK client with every option above set; both uses below build theirs here. */
function sdkClient(opts: AnthropicClientOptions): Anthropic {
  return new Anthropic({
    apiKey: opts.apiKey,
    baseURL: ANTHROPIC_BASE_URL,
    timeout: opts.timeoutMs,
    maxRetries: 0,
    logLevel: "off",
    logger: silent,
    openTelemetry: false,
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
  });
}

/** A Messages client behind the budget's narrow interface. Builds no request until `create`. */
export function createAnthropicClient<P extends LlmParams, R extends LlmResponse>(opts: AnthropicClientOptions): LlmClient<P, R> {
  const client = sdkClient(opts);
  return {
    messages: {
      async create(params: P, options: LlmRequestOptions): Promise<R> {
        // The request types are hand-written (parse/request.ts) and checked against the SDK's in
        // anthropic.test.ts; the cast is the one place the two meet.
        const request = { signal: options.signal, maxRetries: options.maxRetries };
        if ("betas" in params) {
          const body = params as unknown as Anthropic.Beta.MessageCreateParamsNonStreaming;
          return (await client.beta.messages.create(body, request)) as unknown as R;
        }
        const body = params as unknown as Anthropic.MessageCreateParamsNonStreaming;
        return (await client.messages.create(body, request)) as unknown as R;
      },
    },
  };
}

/** What a model's entry says, as far as the budget needs it. */
export interface ModelFacts {
  id: string;
  lifecycle: string;
  /** The models `fallbacks[i].model` may name; [] when fallbacks are not supported; null when the
   *  entry doesn't say. */
  allowedFallbackModels: string[] | null;
}

/** One model's entry from the beta models endpoint, with `betas` as its header. Scripts only. */
export async function retrieveModelInfo(opts: AnthropicClientOptions, model: string, betas: string[] = []): Promise<ModelFacts> {
  const info = await sdkClient(opts).beta.models.retrieve(model, betas.length ? { betas } : {});
  return { id: info.id, lifecycle: info.lifecycle, allowedFallbackModels: info.allowed_fallback_models ?? null };
}
