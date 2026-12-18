// The paced Voyage embedder against a fake Voyage endpoint. PR 4b. No network, no key.

import { describe, expect, it } from "vitest";
import { EMBEDDING_DIMENSIONS } from "../embedding-config";
import { PRIOR_CHARS_PER_TOKEN, TokenBudget, TokenEstimator } from "./embed-budget";
import { EmbedError, maxRequestTokens, NO_CARD_LIMITS, RateWindow, splitBatches, voyageEmbedder, type PacingClock } from "./embedder";

function virtualClock(): PacingClock & { slept: number[] } {
  let now = 0;
  const slept: number[] = [];
  return { now: () => now, sleep: async (ms) => void (slept.push(ms), (now += ms)), slept };
}

interface FakeVoyage {
  fetch: typeof fetch;
  bodies: { input: string[]; output_dimension: number; input_type: string; model: string }[];
  at: number[];
}

/** A fake /v1/embeddings: 4 chars a token; `fail` maps a request number (1-based) to a status. */
function fakeVoyage(clock: PacingClock, opts: { dims?: number; fail?: Record<number, number> } = {}): FakeVoyage {
  const bodies: FakeVoyage["bodies"] = [];
  const at: number[] = [];
  const fetchFn = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as FakeVoyage["bodies"][number];
    bodies.push(body);
    at.push(clock.now());
    const status = opts.fail?.[bodies.length];
    if (status) return new Response(`{"detail":"fake ${status}"}`, { status });
    return new Response(
      JSON.stringify({
        data: body.input.map((_, index) => ({ index, embedding: new Array(opts.dims ?? body.output_dimension).fill(0.25) })),
        usage: { total_tokens: body.input.reduce((n, s) => n + Math.ceil(s.length / 4), 0) },
      }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;
  return { fetch: fetchFn, bodies, at };
}

const text = (n: number, chars = 400) => `${n}:`.padEnd(chars, "x");

describe("voyageEmbedder", () => {
  it("asks for 512 dimensions, document input type, voyage-4, and returns the stored 256-d cut (PR 1g)", async () => {
    const clock = virtualClock();
    const voyage = fakeVoyage(clock);
    const out = await voyageEmbedder({ apiKey: "test", fetch: voyage.fetch, clock })([text(1), text(2)]);
    expect(voyage.bodies[0]).toMatchObject({ output_dimension: 512, input_type: "document", model: "voyage-4" });
    expect(out.embeddings).toHaveLength(2);
    expect(out.embeddings[0]).toHaveLength(EMBEDDING_DIMENSIONS);
    // 512 × 0.25 from the fake: the first 256 renormalised are each 0.25 / (0.25 × √256) = 1/16.
    expect(out.embeddings[0]!.every((x) => Math.abs(x - 1 / 16) < 1e-12)).toBe(true);
    expect(out.tokens).toBe(200);
  });

  it("rejects a vector of another length", async () => {
    const clock = virtualClock();
    const voyage = fakeVoyage(clock, { dims: 1024 });
    await expect(voyageEmbedder({ apiKey: "test", fetch: voyage.fetch, clock })([text(1)])).rejects.toThrow(
      /1024 dimensions, expected 512/,
    );
  });

  it("at the no-card limits, cuts batches under 10k tokens and sends at most 3 requests a minute", async () => {
    const clock = virtualClock();
    const voyage = fakeVoyage(clock);
    // 100 inputs × 4,000 chars ≈ 100k tokens: about ten minutes' allowance at 10k TPM.
    const inputs = Array.from({ length: 100 }, (_, i) => text(i, 4_000));
    const out = await voyageEmbedder({ apiKey: "test", fetch: voyage.fetch, clock })(inputs);
    expect(out.embeddings).toHaveLength(100);
    for (const b of voyage.bodies) {
      expect(b.input.reduce((n, s) => n + Math.ceil(s.length / 4), 0)).toBeLessThanOrEqual(NO_CARD_LIMITS.tpm);
    }
    // Every 60 s window holds at most 3 requests and at most 10k tokens.
    voyage.at.forEach((t, i) => {
      const inWindow = voyage.at.map((u, j) => ({ u, j })).filter(({ u }) => u > t - 60_000 && u <= t);
      expect(inWindow.length).toBeLessThanOrEqual(3);
      const tokens = inWindow.reduce((n, { j }) => n + voyage.bodies[j]!.input.length * 1_000, 0);
      expect(tokens, `window ending at request ${i}`).toBeLessThanOrEqual(NO_CARD_LIMITS.tpm);
    });
    expect(clock.now()).toBeGreaterThan(8 * 60_000);
  });

  it("a request that fails after earlier ones succeeded throws EmbedError carrying their tokens", async () => {
    const clock = virtualClock();
    const voyage = fakeVoyage(clock, { fail: { 2: 400 } });
    const embed = voyageEmbedder({ apiKey: "test", fetch: voyage.fetch, clock, batchSize: 2, limits: { rpm: 100, tpm: 1_000_000 } });
    const err = await embed([text(1), text(2), text(3)]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EmbedError);
    expect((err as EmbedError).tokens).toBe(200);
    expect((err as EmbedError).message).toMatch(/Voyage 400/);
  });

  it("retries a 429 (voyage.ts backoff) and succeeds", async () => {
    const clock = virtualClock();
    const voyage = fakeVoyage(clock, { fail: { 1: 429 } });
    const out = await voyageEmbedder({ apiKey: "test", fetch: voyage.fetch, clock, retryDelays: [1_000] })([text(1)]);
    expect(out.embeddings).toHaveLength(1);
    expect(voyage.bodies).toHaveLength(2);
  });
});

describe("splitBatches", () => {
  it("respects both the input count and the token estimate", () => {
    const est = new TokenEstimator();
    const inputs = Array.from({ length: 10 }, (_, i) => text(i, 300)); // 100 tokens each at 3 chars/token
    expect(splitBatches(inputs, 4, 1_000, est).map((b) => b.length)).toEqual([4, 4, 2]);
    expect(splitBatches(inputs, 128, 250, est).map((b) => b.length)).toEqual([2, 2, 2, 2, 2]);
    // An input bigger than the limit alone still gets sent, on its own.
    expect(splitBatches([text(1, 3_000), text(2, 30)], 128, 500, est).map((b) => b.length)).toEqual([1, 1]);
  });
});

describe("RateWindow", () => {
  it("waits for the oldest request to leave the minute", async () => {
    const clock = virtualClock();
    const w = new RateWindow({ rpm: 2, tpm: 1_000 }, clock);
    await w.wait(100);
    w.record(100);
    await w.wait(100);
    w.record(100);
    expect(clock.now()).toBe(0);
    await w.wait(100);
    expect(clock.now()).toBe(60_001);
  });
});

describe("TokenEstimator and TokenBudget", () => {
  it("starts pessimistic, then follows what Voyage charged, with a margin", () => {
    const est = new TokenEstimator();
    expect(est.estimate(3_000)).toBe(3_000 / PRIOR_CHARS_PER_TOKEN);
    est.observe(5_000, 1_000); // 5 chars/token measured
    expect(est.charsPerToken).toBeCloseTo(4.5);
    expect(est.estimate(4_500)).toBe(1_000);
  });

  it("fits only what leaves the total at or under the cap", () => {
    const b = new TokenBudget(1_000);
    b.spent = 900;
    expect(b.fits(100)).toBe(true);
    expect(b.fits(101)).toBe(false);
    expect(() => new TokenBudget(-1)).toThrow();
  });

  it("one request at the no-card limits carries at most 9,000 estimated tokens", () => {
    expect(maxRequestTokens(NO_CARD_LIMITS)).toBe(9_000);
  });
});
