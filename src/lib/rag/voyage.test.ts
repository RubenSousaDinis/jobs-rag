import { describe, expect, it } from "vitest";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL } from "../embedding-config";
import { embed, EMBEDDINGS_URL } from "./voyage";

type Call = { url: string; auth: string | null; body: { input: string[]; input_type: string; model: string; output_dimension: number; truncation: boolean } };

// A fake Voyage: answers each input with a vector of the requested length whose first value is the
// input's length, and fails the first requests with the given statuses. Never the real API.
function fakeVoyage(failures: number[] = [], opts: { reverse?: boolean; dims?: number } = {}) {
  const calls: Call[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Call["body"];
    calls.push({ url, auth: new Headers(init.headers).get("authorization"), body });
    const status = failures.shift();
    if (status) return new Response("nope", { status });
    const dims = opts.dims ?? body.output_dimension;
    const data = body.input.map((text, index) => ({ embedding: [text.length, ...Array(dims - 1).fill(0)], index }));
    if (opts.reverse) data.reverse();
    return Response.json({ object: "list", data, model: body.model, usage: { total_tokens: body.input.length * 10 } });
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

const noSleep = async () => {};
const first = (r: { embeddings: number[][] }) => r.embeddings.map((e) => e[0]);

describe("embed", () => {
  it("batches the inputs, keeps their order and returns token usage", async () => {
    const voyage = fakeVoyage();
    const result = await embed(["a", "bb", "ccc"], "document", { apiKey: "k", fetch: voyage.fetch, batchSize: 2 });
    expect(voyage.calls.map((c) => c.body.input)).toEqual([["a", "bb"], ["ccc"]]);
    expect(first(result)).toEqual([1, 2, 3]);
    expect(result.tokens).toBe(30);
  });

  it("sends the model, input type, output dimension and no truncation", async () => {
    const voyage = fakeVoyage();
    await embed(["q"], "query", { apiKey: "k", fetch: voyage.fetch });
    expect(voyage.calls[0]).toEqual({
      url: EMBEDDINGS_URL,
      auth: "Bearer k",
      body: { input: ["q"], model: EMBEDDING_MODEL, input_type: "query", output_dimension: EMBEDDING_DIMENSIONS, truncation: false },
    });
  });

  it("uses input_type document for documents", async () => {
    const voyage = fakeVoyage();
    await embed(["d"], "document", { apiKey: "k", fetch: voyage.fetch });
    expect(voyage.calls[0]!.body.input_type).toBe("document");
  });

  it("returns vectors of EMBEDDING_DIMENSIONS", async () => {
    const result = await embed(["a"], "document", { apiKey: "k", fetch: fakeVoyage().fetch });
    expect(result.embeddings[0]).toHaveLength(EMBEDDING_DIMENSIONS);
  });

  it("fails loudly when Voyage ignores the requested dimension", async () => {
    const voyage = fakeVoyage([], { dims: 1024 });
    await expect(embed(["a"], "document", { apiKey: "k", fetch: voyage.fetch })).rejects.toThrow(
      `Voyage returned 1024 dimensions, expected ${EMBEDDING_DIMENSIONS}`,
    );
  });

  it("orders by the returned index, not by array order", async () => {
    const voyage = fakeVoyage([], { reverse: true });
    expect(first(await embed(["a", "bb"], "document", { apiKey: "k", fetch: voyage.fetch }))).toEqual([1, 2]);
  });

  it("makes no request for no inputs", async () => {
    const voyage = fakeVoyage();
    expect(await embed([], "document", { apiKey: "k", fetch: voyage.fetch })).toEqual({ embeddings: [], tokens: 0 });
    expect(voyage.calls).toHaveLength(0);
  });

  it("retries a 429 and a 5xx, then succeeds", async () => {
    const voyage = fakeVoyage([429, 503]);
    const waits: number[] = [];
    const result = await embed(["a"], "document", {
      apiKey: "k",
      fetch: voyage.fetch,
      retryDelays: [10, 20, 30],
      sleep: async (ms) => void waits.push(ms),
    });
    expect(first(result)).toEqual([1]);
    expect(waits).toEqual([10, 20]);
  });

  it("fails at once on a 401", async () => {
    const voyage = fakeVoyage([401]);
    await expect(embed(["a"], "document", { apiKey: "bad", fetch: voyage.fetch, sleep: noSleep })).rejects.toThrow("Voyage 401");
    expect(voyage.calls).toHaveLength(1);
  });

  it("gives up after the last retry", async () => {
    const voyage = fakeVoyage([429, 429, 429]);
    await expect(
      embed(["a"], "document", { apiKey: "k", fetch: voyage.fetch, retryDelays: [1, 1], sleep: noSleep }),
    ).rejects.toThrow("Voyage 429");
    expect(voyage.calls).toHaveLength(3);
  });

  it("rejects a response with the wrong number of embeddings", async () => {
    const fetch = (async () => Response.json({ data: [], usage: { total_tokens: 0 } })) as unknown as typeof globalThis.fetch;
    await expect(embed(["a"], "document", { apiKey: "k", fetch })).rejects.toThrow("0 embeddings for 1 inputs");
  });
});
