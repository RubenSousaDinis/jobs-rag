import { describe, expect, it } from "vitest";
import {
  answerPriceOf,
  FALLBACK_ONLY_PRICES,
  PRICES,
  REQUEST_OVERHEAD_TOKENS,
  costMicros,
  inputTokensUpperBound,
  microsToUsd,
  priceOf,
  usdToMicros,
  worstCaseMicros,
  type LlmUsage,
} from "./prices";

const haiku = PRICES["claude-haiku-5-5"]!;
const sonnet = PRICES["claude-sonnet-5-5"]!;
const opus = PRICES["claude-opus-5-5"]!;

describe("costMicros", () => {
  it.each<[string, typeof opus, LlmUsage, number]>([
    // Spec §8's parse: ~800 in, ~300 out on Haiku = $0.00023, rounded up to the micro-dollar.
    ["haiku parse", haiku, { input_tokens: 800, output_tokens: 300 }, 230],
    // Spec §9's answer: ~15k in, ~2k out on Opus = $0.06 + $0.04.
    ["opus answer", opus, { input_tokens: 15_000, output_tokens: 2_000 }, 100_000],
    ["sonnet answer", sonnet, { input_tokens: 15_000, output_tokens: 2_000 }, 50_000],
    // Cache reads at 0.05x on Opus 5.5: 10k reads = $0.002, not the usual 0.1x ($0.004).
    ["opus cache read", opus, { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 10_000 }, 2_000],
    // A write with no TTL split is priced at the 1-hour rate ($8/MTok), the dearer one.
    ["opus write, no split", opus, { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1_000 }, 8_000],
    [
      "opus write, split 5m/1h",
      opus,
      {
        input_tokens: 0,
        output_tokens: 0,
        cache_creation_input_tokens: 1_000,
        cache_creation: { ephemeral_5m_input_tokens: 600, ephemeral_1h_input_tokens: 400 },
      },
      600 * 5 + 400 * 8,
    ],
    // Haiku over 100k prompt tokens: every token at the 5x tier.
    ["haiku at 100k (standard)", haiku, { input_tokens: 100_000, output_tokens: 0 }, 10_000],
    ["haiku at 100,001 (long)", haiku, { input_tokens: 100_001, output_tokens: 0 }, 50_001],
    // Cache reads count toward Haiku's prompt length.
    ["haiku long via reads", haiku, { input_tokens: 1, output_tokens: 0, cache_read_input_tokens: 100_000 }, 5_001],
    ["null cache fields", opus, { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: null, cache_creation_input_tokens: null }, 24],
    ["zero usage", opus, { input_tokens: 0, output_tokens: 0 }, 0],
    // 1 Haiku input token is $0.0000001: rounds up to 1 micro-dollar, never down to 0.
    ["rounds up", haiku, { input_tokens: 1, output_tokens: 0 }, 1],
  ])("%s", (_name, price, usage, micros) => {
    expect(costMicros(price, usage)).toBe(micros);
  });
});

describe("worstCaseMicros", () => {
  it("prices input at the input rate and output at max_tokens", () => {
    expect(worstCaseMicros(opus, { inputTokensBound: 10_000, maxTokens: 1_000, usesCache: false })).toBe(40_000 + 20_000);
  });

  it("prices input at the 1-hour write rate when the request caches", () => {
    expect(worstCaseMicros(opus, { inputTokensBound: 10_000, maxTokens: 0, usesCache: true })).toBe(80_000);
  });

  it("uses Haiku's long tier when the bound is over 100k", () => {
    expect(worstCaseMicros(haiku, { inputTokensBound: 200_000, maxTokens: 1_000, usesCache: false })).toBe(100_000 + 2_500);
  });

  it("is never below the real cost of any usage that fits the bound", () => {
    // Every way of splitting a 20k-token prompt over input / reads / writes, with any output up to
    // max_tokens, costs at most the worst case.
    for (const price of [haiku, sonnet, opus]) {
      const worst = worstCaseMicros(price, { inputTokensBound: 20_000, maxTokens: 4_000, usesCache: true });
      for (const [input, read, write] of [
        [20_000, 0, 0],
        [0, 20_000, 0],
        [0, 0, 20_000],
        [5_000, 5_000, 10_000],
      ] as const) {
        const real = costMicros(price, {
          input_tokens: input,
          output_tokens: 4_000,
          cache_read_input_tokens: read,
          cache_creation_input_tokens: write,
        });
        expect(real).toBeLessThanOrEqual(worst);
      }
    }
  });
});

describe("inputTokensUpperBound", () => {
  it("counts UTF-8 bytes, so multi-byte text is not under-counted", () => {
    expect(inputTokensUpperBound("abc")).toBe(3 + REQUEST_OVERHEAD_TOKENS);
    expect(inputTokensUpperBound("ção")).toBe(5 + REQUEST_OVERHEAD_TOKENS);
    expect(inputTokensUpperBound("日本")).toBe(6 + REQUEST_OVERHEAD_TOKENS);
  });
});

describe("answerPriceOf (PR 10a)", () => {
  it("knows the requestable models and the fallback-only ones, and nothing else", () => {
    expect(answerPriceOf("claude-opus-5-5")).toBe(opus);
    expect(answerPriceOf("claude-opus-4-8")).toBe(FALLBACK_ONLY_PRICES["claude-opus-4-8"]);
    expect(answerPriceOf("claude-opus-5-20261101")).toBe(FALLBACK_ONLY_PRICES["claude-opus-5"]);
    expect(answerPriceOf("claude-opus-4-8-latest")).toBeUndefined();
    expect(answerPriceOf("toString")).toBeUndefined();
    // Opus 5 and 4.8: $5 / $25, cache hits $0.50 (pricing page, read 2026-12-13).
    expect(costMicros(FALLBACK_ONLY_PRICES["claude-opus-4-8"]!, { input_tokens: 15_000, output_tokens: 2_000, cache_read_input_tokens: 10_000 })).toBe(
      75_000 + 50_000 + 5_000,
    );
  });
});

describe("priceOf", () => {
  it("knows only the listed models, and not inherited object keys", () => {
    expect(priceOf("claude-opus-5-5")).toBe(opus);
    expect(priceOf("claude-opus-4-8")).toBeUndefined();
    expect(priceOf("toString")).toBeUndefined();
  });

  it.each([
    ["dated snapshot of a known model", "claude-opus-5-5-20261201", opus],
    ["dated snapshot of Haiku", "claude-haiku-5-5-20260915", haiku],
    ["unrelated model with a date", "claude-opus-4-8-20260101", undefined],
    ["known model with a short suffix", "claude-opus-5-5-2026", undefined],
    ["known model with a non-date suffix", "claude-opus-5-5-latest", undefined],
    ["known model with a nine-digit suffix", "claude-opus-5-5-202612011", undefined],
    ["a prefix of a known model", "claude-opus-5-20261201", undefined],
    ["inherited key with a date", "toString-20261201", undefined],
  ])("%s: %s", (_name, model, expected) => {
    expect(priceOf(model)).toBe(expected);
  });
});

describe("micro-dollar strings", () => {
  it.each([
    [0, "0.000000"],
    [1, "0.000001"],
    [2_000_000, "2.000000"],
    [1_234_567, "1.234567"],
    [40_000_000, "40.000000"],
  ])("%d <-> %s", (micros, text) => {
    expect(microsToUsd(micros)).toBe(text);
    expect(usdToMicros(text)).toBe(micros);
  });

  it("parses what Postgres prints for numeric sums", () => {
    expect(usdToMicros("0")).toBe(0);
    expect(usdToMicros("1.5")).toBe(1_500_000);
    expect(() => usdToMicros("1e3")).toThrow();
  });
});
