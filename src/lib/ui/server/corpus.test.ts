// The home page's corpus numbers: five minutes in memory on success, one minute on failure. PR 7.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchClient } from "../../search/client";
import { CORPUS_FAILURE_TTL_MS, CORPUS_TTL_MS, homeCorpus, resetCorpusCache } from "./corpus";

const CORPUS = { jobs: 199, companies: 19, chunks: 1592, lastCrawlAt: "2026-12-13T09:16:00.000Z" };
const T0 = Date.parse("2026-12-13T12:00:00Z");

function client(answer: () => ReturnType<SearchClient["corpus"]>) {
  const corpus = vi.fn(answer);
  return { corpus, make: () => ({ mode: "in-process", search: vi.fn(), corpus }) as unknown as SearchClient };
}

beforeEach(() => resetCorpusCache());

describe("homeCorpus", () => {
  it("asks once inside five minutes, and again after", async () => {
    const c = client(async () => ({ ok: true, corpus: CORPUS }) as never);
    expect(await homeCorpus({}, T0, c.make)).toEqual(CORPUS);
    expect(await homeCorpus({}, T0 + CORPUS_TTL_MS - 1, c.make)).toEqual(CORPUS);
    expect(c.corpus).toHaveBeenCalledTimes(1);
    await homeCorpus({}, T0 + CORPUS_TTL_MS, c.make);
    expect(c.corpus).toHaveBeenCalledTimes(2);
  });

  it("a failure is null, kept one minute and not five", async () => {
    const c = client(async () => ({ ok: false, reason: "unavailable", cause: "database" }) as never);
    expect(await homeCorpus({}, T0, c.make)).toBeNull();
    await homeCorpus({}, T0 + CORPUS_FAILURE_TTL_MS - 1, c.make);
    expect(c.corpus).toHaveBeenCalledTimes(1);
    await homeCorpus({}, T0 + CORPUS_FAILURE_TTL_MS, c.make);
    expect(c.corpus).toHaveBeenCalledTimes(2);
    expect(CORPUS_FAILURE_TTL_MS).toBeLessThan(CORPUS_TTL_MS);
  });

  it("a client that throws gives null, and is asked again after a minute", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const c = client(async () => {
      throw new Error("down");
    });
    expect(await homeCorpus({}, T0, c.make)).toBeNull();
    const ok = client(async () => ({ ok: true, corpus: CORPUS }) as never);
    expect(await homeCorpus({}, T0 + CORPUS_FAILURE_TTL_MS, ok.make)).toEqual(CORPUS);
    const broken = () => {
      throw new Error("bad url");
    };
    resetCorpusCache();
    expect(await homeCorpus({}, T0, broken as never)).toBeNull();
    error.mockRestore();
  });
});
