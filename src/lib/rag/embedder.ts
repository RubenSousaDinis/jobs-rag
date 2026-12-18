// The Voyage-backed document embedder the crawl and the backfill share. PR 4b; lesson 03.
//
// `voyage.ts` is the bare client (one endpoint, retries on 429/5xx). This adds what a long run
// needs on top of it:
//   - rate pacing. Without a payment method Voyage allows 3 requests and 10k tokens a minute
//     (measured in the earlier project, vagas; Voyage's rate-limit page gives no figure for that
//     tier). One batch of 128 chunks is ~25–35k tokens, over that minute's allowance on its own, so
//     batches are cut to fit the token limit and spaced to fit both limits. The no-card limits are
//     the default: this project never adds a card (CLAUDE.md, "Money"). An account with higher
//     limits passes them in;
//   - honest accounting when a board's embedding fails halfway: the tokens Voyage already charged
//     for the batches that succeeded travel with the error (`EmbedError.tokens`), so the crawl
//     records them instead of losing them.

import type { Embedder } from "../crawl/crawl";
import { EMBEDDING_REQUEST_DIMENSIONS, toStoredVector } from "../embedding-config";
import { charsOf, TokenEstimator } from "./embed-budget";
import { BATCH_SIZE, embed, type EmbedOptions } from "./voyage";

export interface RateLimits {
  /** Requests per minute. */
  rpm: number;
  /** Tokens per minute. */
  tpm: number;
}

/** Voyage without a payment method (vagas' measurement; see the header). */
export const NO_CARD_LIMITS: RateLimits = { rpm: 3, tpm: 10_000 };

/** Keep each request's estimate this far under the per-minute token limit. */
const REQUEST_SHARE_OF_TPM = 0.9;

const MINUTE_MS = 60_000;

/** A failed embedding, with the tokens already charged for earlier batches of the same call. */
export class EmbedError extends Error {
  constructor(
    message: string,
    readonly tokens: number,
  ) {
    super(message);
    this.name = "EmbedError";
  }
}

export interface PacingClock {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

const realClock: PacingClock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

/**
 * A sliding one-minute window of requests and the tokens they cost. `wait` returns once one more
 * request of `estimate` tokens fits both limits. A request bigger than the whole token limit waits
 * for an empty window: it can't fit better than that.
 */
export class RateWindow {
  private sent: { at: number; tokens: number }[] = [];

  constructor(
    private readonly limits: RateLimits,
    private readonly clock: PacingClock = realClock,
  ) {}

  async wait(estimate: number): Promise<void> {
    for (;;) {
      const now = this.clock.now();
      this.sent = this.sent.filter((s) => now - s.at < MINUTE_MS);
      const tokens = this.sent.reduce((n, s) => n + s.tokens, 0);
      const fitsRequests = this.sent.length < this.limits.rpm;
      const fitsTokens = this.sent.length === 0 || tokens + estimate <= this.limits.tpm;
      if (fitsRequests && fitsTokens) return;
      // The oldest entry leaving the window is the next moment anything can change.
      const oldest = this.sent[0]!;
      await this.clock.sleep(oldest.at + MINUTE_MS - now + 1);
    }
  }

  record(tokens: number): void {
    this.sent.push({ at: this.clock.now(), tokens });
  }
}

/**
 * Splits inputs into request batches: at most `maxInputs` each, and at most `maxTokens` estimated
 * tokens each (an input bigger than that alone gets a batch of its own).
 */
export function splitBatches(
  inputs: readonly string[],
  maxInputs: number,
  maxTokens: number,
  estimator: TokenEstimator,
): string[][] {
  const out: string[][] = [];
  let current: string[] = [];
  let chars = 0;
  for (const input of inputs) {
    const fits = current.length < maxInputs && estimator.estimate(chars + input.length) <= maxTokens;
    if (current.length > 0 && !fits) {
      out.push(current);
      current = [];
      chars = 0;
    }
    current.push(input);
    chars += input.length;
  }
  if (current.length > 0) out.push(current);
  return out;
}

export interface VoyageEmbedderOptions {
  apiKey: string;
  fetch: typeof fetch;
  limits?: RateLimits;
  batchSize?: number;
  clock?: PacingClock;
  /** Passed to voyage.ts; tests shorten the retry waits. */
  retryDelays?: number[];
  dimensions?: number;
}

/** Largest number of estimated tokens one request may carry under `limits`. */
export const maxRequestTokens = (limits: RateLimits) => Math.floor(limits.tpm * REQUEST_SHARE_OF_TPM);

/**
 * An `Embedder` (document side) over Voyage: batched, paced, and checked for dimension in
 * `voyage.ts` before anything is returned. Returns vectors cut to EMBEDDING_DIMENSIONS.
 */
export function voyageEmbedder(options: VoyageEmbedderOptions): Embedder {
  const limits = options.limits ?? NO_CARD_LIMITS;
  const clock = options.clock ?? realClock;
  const window = new RateWindow(limits, clock);
  const estimator = new TokenEstimator();
  const voyage: EmbedOptions = {
    apiKey: options.apiKey,
    fetch: options.fetch,
    dimensions: options.dimensions ?? EMBEDDING_REQUEST_DIMENSIONS,
    retryDelays: options.retryDelays,
    sleep: clock.sleep,
  };

  return async (inputs) => {
    const embeddings: number[][] = [];
    let tokens = 0;
    for (const batch of splitBatches(inputs, options.batchSize ?? BATCH_SIZE, maxRequestTokens(limits), estimator)) {
      const chars = charsOf(batch);
      await window.wait(estimator.estimate(chars));
      let out;
      try {
        out = await embed(batch, "document", { ...voyage, batchSize: batch.length });
      } catch (err) {
        // A failed request still occupies its slot in the minute.
        window.record(0);
        throw new EmbedError(err instanceof Error ? err.message : String(err), tokens);
      }
      window.record(out.tokens);
      estimator.observe(chars, out.tokens);
      tokens += out.tokens;
      // Stored and searched at 256 (PR 1g): the same cut as every query and the migrated rows.
      embeddings.push(...out.embeddings.map(toStoredVector));
    }
    return { embeddings, tokens };
  };
}
