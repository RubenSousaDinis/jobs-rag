// What an Anthropic call costs, from its token usage, and the most it could cost before it is sent.
// PR 8, lesson 09.
//
// Prices read from https://platform.claude.com/docs/en/about-claude/pricing on 2026-12-12
// (first-party Claude API, global routing, standard speed, no batch). They match spec §15 on the
// input and output rates. Two things spec §15 does not say, both taken from that page:
//   - Cache reads on Opus 5.5 and Sonnet 5.5 are 0.05x input, not the usual 0.1x.
//   - Haiku 5.5 costs 5x more when a request's prompt (input + cache reads + cache writes) is over
//     100,000 tokens.
// Neither changes the $2/day and $40/month arithmetic: the calls we plan are far below 100k tokens.
//
// Money is held as integers. A price is micro-dollars per million tokens, so tokens x price is an
// exact integer in "micro-dollars per million"; one division at the end gives micro-dollars, which
// is exactly `llm_usage.cost_usd`'s scale (numeric(12,6)). Floats would drift in the daily sum.

/** Micro-dollars per million tokens: $4 / MTok is 4_000_000. */
type MicroPerMTok = number;

export interface PriceTier {
  input: MicroPerMTok;
  cacheWrite5m: MicroPerMTok;
  cacheWrite1h: MicroPerMTok;
  cacheRead: MicroPerMTok;
  output: MicroPerMTok;
}

export interface ModelPrice {
  standard: PriceTier;
  /** A higher tier for prompts over `threshold` tokens (Haiku 5.5 only). */
  long?: { threshold: number; tier: PriceTier };
}

const usd = (dollars: number): MicroPerMTok => Math.round(dollars * 1_000_000);

export const PRICES_SOURCE = "https://platform.claude.com/docs/en/about-claude/pricing";
export const PRICES_READ_ON = "2026-12-12";

/**
 * Only the models the app may call. A model missing here can't be priced, so the budget wrapper
 * refuses to send it: an unknown price must never be treated as zero.
 */
export const PRICES: Readonly<Record<string, ModelPrice>> = {
  "claude-haiku-5-5": {
    standard: { input: usd(0.1), cacheWrite5m: usd(0.125), cacheWrite1h: usd(0.2), cacheRead: usd(0.01), output: usd(0.5) },
    long: {
      threshold: 100_000,
      tier: { input: usd(0.5), cacheWrite5m: usd(0.625), cacheWrite1h: usd(1), cacheRead: usd(0.05), output: usd(2.5) },
    },
  },
  "claude-sonnet-5-5": {
    standard: { input: usd(2), cacheWrite5m: usd(2.5), cacheWrite1h: usd(4), cacheRead: usd(0.1), output: usd(10) },
  },
  "claude-opus-5-5": {
    standard: { input: usd(4), cacheWrite5m: usd(5), cacheWrite1h: usd(8), cacheRead: usd(0.2), output: usd(20) },
  },
};

/**
 * Models the app never requests, which may still *answer* one of its requests: the targets of a
 * server-side refusal fallback (PR 10a; budget.ts, FALLBACK_TARGETS). Kept out of PRICES so a
 * request naming one of them is still refused as unpriced. Same pricing page, read 2026-12-13:
 * Opus 5 and Opus 4.8 are $5 / $25, cache writes $6.25 (5m) and $10 (1h), cache hits $0.50.
 */
export const FALLBACK_ONLY_PRICES: Readonly<Record<string, ModelPrice>> = {
  "claude-opus-5": {
    standard: { input: usd(5), cacheWrite5m: usd(6.25), cacheWrite1h: usd(10), cacheRead: usd(0.5), output: usd(25) },
  },
  "claude-opus-4-8": {
    standard: { input: usd(5), cacheWrite5m: usd(6.25), cacheWrite1h: usd(10), cacheRead: usd(0.5), output: usd(25) },
  },
};

/** One attempt of a call, as `usage.iterations` reports it when a server-side fallback ran. */
export interface LlmIteration extends LlmUsageTokens {
  /** "message" for an attempt that declined, "fallback_message" for the one that served the turn. */
  type: string;
  /** The SDK's beta types allow null (BetaMessageIterationUsage) and no field at all
   *  (BetaCompactionIterationUsage). PR 10b, found by anthropic.test.ts. */
  model?: string | null;
}

interface LlmUsageTokens {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  /** The split of cache writes by TTL. When absent, every write is priced at the 1-hour rate. */
  cache_creation?: { ephemeral_5m_input_tokens?: number | null; ephemeral_1h_input_tokens?: number | null } | null;
}

/** The `usage` object of a Messages API response, as far as pricing needs it. */
export interface LlmUsage extends LlmUsageTokens {
  /**
   * Every attempt of a call that used server-side fallback (refusals-and-fallback docs, "Billing
   * and rate limits", read 2026-12-13): "The `usage.iterations` array is the per-attempt record of
   * what you're billed. The top-level `usage` counts describe only the attempt that produced the
   * returned message." So when it is present, the cost is the sum of its entries (budget.ts).
   */
  iterations?: readonly LlmIteration[] | null;
}

/**
 * The price of a model ID, also when the API names it as a dated snapshot of a known model
 * ("claude-opus-5-5-20261201"). An answer under a snapshot ID that didn't match would be settled
 * at its worst case on every call, and the day's budget would run out many times too early.
 * Only an eight-digit date suffix is accepted: any other unknown ID stays unpriced.
 */
export function priceOf(model: string): ModelPrice | undefined {
  if (Object.hasOwn(PRICES, model)) return PRICES[model];
  const base = /^(.+)-\d{8}$/.exec(model)?.[1];
  return base !== undefined && Object.hasOwn(PRICES, base) ? PRICES[base] : undefined;
}

/**
 * The price of a model that answered a call: one the app may request, or a fallback target. Used
 * to settle, never to decide whether a request may be sent (that is `priceOf`).
 */
export function answerPriceOf(model: string): ModelPrice | undefined {
  const own = priceOf(model);
  if (own) return own;
  if (Object.hasOwn(FALLBACK_ONLY_PRICES, model)) return FALLBACK_ONLY_PRICES[model];
  const base = /^(.+)-\d{8}$/.exec(model)?.[1];
  return base !== undefined && Object.hasOwn(FALLBACK_ONLY_PRICES, base) ? FALLBACK_ONLY_PRICES[base] : undefined;
}

function tierFor(price: ModelPrice, promptTokens: number): PriceTier {
  return price.long && promptTokens > price.long.threshold ? price.long.tier : price.standard;
}

/** Rounds up: a fraction of a micro-dollar is still spent, and the ledger must never under-count. */
function toMicro(microPerMillion: number): number {
  return Math.ceil(microPerMillion / 1_000_000);
}

const n = (v: number | null | undefined): number => (typeof v === "number" && v > 0 ? v : 0);

/** The real cost of a finished call, in micro-dollars. */
export function costMicros(price: ModelPrice, usage: LlmUsageTokens): number {
  const input = n(usage.input_tokens);
  const output = n(usage.output_tokens);
  const read = n(usage.cache_read_input_tokens);
  const write = n(usage.cache_creation_input_tokens);
  const tier = tierFor(price, input + read + write);

  // Writes the response didn't attribute to the 5-minute TTL are priced at the dearer 1-hour rate.
  const write5m = Math.min(write, n(usage.cache_creation?.ephemeral_5m_input_tokens));
  const write1h = write - write5m;

  return toMicro(
    input * tier.input +
      write5m * tier.cacheWrite5m +
      write1h * tier.cacheWrite1h +
      read * tier.cacheRead +
      output * tier.output,
  );
}

/**
 * Tokens are never more than UTF-8 bytes: Claude's tokenizer works on bytes and every token covers
 * at least one. The JSON text of the request is a few percent longer than the text the model reads
 * (keys, quotes, escapes), which only adds margin. The fixed overhead covers what the API adds
 * that isn't in the request body, such as the tool-use system prompt (286 tokens on these models,
 * same pricing page).
 */
export const REQUEST_OVERHEAD_TOKENS = 1_000;

export function inputTokensUpperBound(requestJson: string): number {
  return Buffer.byteLength(requestJson, "utf8") + REQUEST_OVERHEAD_TOKENS;
}

/**
 * The most a call can cost, in micro-dollars, before it is sent. Input is priced at the dearest
 * input rate the request can be billed at (a 1-hour cache write when the request asks for any
 * caching), output at `max_tokens` (thinking tokens are output and are inside `max_tokens`).
 */
export function worstCaseMicros(
  price: ModelPrice,
  request: { inputTokensBound: number; maxTokens: number; usesCache: boolean },
): number {
  const tier = tierFor(price, request.inputTokensBound);
  const inputRate = request.usesCache ? Math.max(tier.input, tier.cacheWrite1h, tier.cacheWrite5m) : tier.input;
  return toMicro(request.inputTokensBound * inputRate + request.maxTokens * tier.output);
}

export function microsToUsd(micros: number): string {
  // Fixed six decimals, the scale of llm_usage.cost_usd, built from integers so nothing rounds.
  const sign = micros < 0 ? "-" : "";
  const abs = Math.abs(micros);
  return `${sign}${Math.floor(abs / 1_000_000)}.${String(abs % 1_000_000).padStart(6, "0")}`;
}

export function usdToMicros(value: string): number {
  const m = /^(-?)(\d+)(?:\.(\d{1,6}))?$/.exec(value.trim());
  if (!m) throw new Error(`not a decimal dollar amount: ${value}`);
  const micros = Number(m[2]) * 1_000_000 + Number((m[3] ?? "").padEnd(6, "0"));
  return m[1] === "-" ? -micros : micros;
}
