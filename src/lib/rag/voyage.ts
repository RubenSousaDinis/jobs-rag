// Voyage AI embeddings: a thin client over one endpoint, no SDK. PR 4a, lesson 03. Ported from the
// earlier project (vagas, src/lib/rag/voyage.ts), with `output_dimension` added and the rerank call
// left out (rerank lost there: recall@5 88% against hybrid's 92%; spec §7).
//
// input_type matters. Voyage prepends a different hidden prompt for documents ("Represent the
// document for retrieval: …") and for queries ("Represent the query for retrieving supporting
// documents: …"). A question and the passage that answers it don't look alike; the two prompts
// pull them towards each other. Embedding both sides as "document" still works, just worse.
//
// `fetch` is passed in, so tests run against a fake and nothing here reads a key from the
// environment: the caller does.

import { EMBEDDING_MODEL, EMBEDDING_REQUEST_DIMENSIONS } from "../embedding-config";

export type InputType = "document" | "query";

// Inputs per request. Voyage accepts far more; 128 keeps each request small enough that a retry
// is cheap. Earlier project: one batch of 128 chunks was ~35k tokens (measured there).
export const BATCH_SIZE = 128;

// Waits before each retry of a 429 or 5xx, in ms. Without a payment method on the account Voyage
// allows 3 requests a minute (read from Voyage's docs in the earlier project), so the last wait is
// long.
export const RETRY_DELAYS_MS = [1_000, 5_000, 20_000, 60_000];

export type EmbedOptions = {
  apiKey: string;
  fetch: typeof fetch;
  batchSize?: number;
  retryDelays?: number[];
  /** Handed to every request (PR 5s): the query embed step's deadline and the caller's abort. */
  signal?: AbortSignal;
  sleep?: (ms: number) => Promise<void>;
  /** Defaults to EMBEDDING_REQUEST_DIMENSIONS; only the dimension experiment of spec §0 should change it. */
  dimensions?: number;
};

export type EmbedResult = { embeddings: number[][]; tokens: number };

type VoyageResponse = {
  data: { embedding: number[]; index: number }[];
  usage: { total_tokens: number };
};

export const EMBEDDINGS_URL = "https://api.voyageai.com/v1/embeddings";

/**
 * What kind of failure a Voyage call was (PR 5b). The message is unchanged from before (the batch
 * embed logs it); code that answers the public decides by `failure`, and never shows the message,
 * which can hold up to 300 characters of Voyage's response.
 */
/** `bad_response`: the body isn't JSON. `bad_embedding`: JSON, but not the embeddings asked for. */
export type VoyageFailure = "rate_limited" | "http" | "network" | "bad_response" | "bad_embedding";

export class VoyageError extends Error {
  constructor(
    message: string,
    readonly failure: VoyageFailure,
    readonly status: number | null = null,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "VoyageError";
  }
}

export async function embed(texts: string[], inputType: InputType, options: EmbedOptions): Promise<EmbedResult> {
  const batchSize = options.batchSize ?? BATCH_SIZE;
  const dimensions = options.dimensions ?? EMBEDDING_REQUEST_DIMENSIONS;
  const embeddings: number[][] = [];
  let tokens = 0;
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    // truncation: false — a chunk longer than the model's context should fail loudly, not be
    // embedded from its first half. Chunks are ≤ 1,500 characters (~375 tokens) against a 32k
    // limit, so this only fires on a bug.
    const response = await post<VoyageResponse>(
      EMBEDDINGS_URL,
      {
        input: batch,
        model: EMBEDDING_MODEL,
        input_type: inputType,
        output_dimension: dimensions,
        truncation: false,
      },
      options,
    );
    if (response.data.length !== batch.length) {
      throw new VoyageError(`Voyage returned ${response.data.length} embeddings for ${batch.length} inputs`, "bad_embedding");
    }
    // The API says data comes back in input order, but each item carries its index: sort by it
    // rather than trust the order.
    for (const item of [...response.data].sort((a, b) => a.index - b.index)) {
      // The column is halfvec(N): a vector of another length would fail on insert, far from here.
      // Fail now, with the reason.
      if (item.embedding.length !== dimensions) {
        throw new VoyageError(`Voyage returned ${item.embedding.length} dimensions, expected ${dimensions}`, "bad_embedding");
      }
      embeddings.push(item.embedding);
    }
    tokens += response.usage.total_tokens;
  }
  return { embeddings, tokens };
}

async function post<T>(url: string, body: unknown, options: EmbedOptions): Promise<T> {
  const delays = options.retryDelays ?? RETRY_DELAYS_MS;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await options.fetch(url, {
        method: "POST",
        headers: { authorization: `Bearer ${options.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify(body),
        ...(options.signal ? { signal: options.signal } : {}),
      });
    } catch (err) {
      // A timeout or an abort is the caller's own signal: passed on as it is.
      const name = (err as { name?: unknown } | null)?.name;
      if (name === "TimeoutError" || name === "AbortError") throw err;
      throw new VoyageError(err instanceof Error ? err.message : String(err), "network", null, { cause: err });
    }
    if (res.ok) {
      try {
        return (await res.json()) as T;
      } catch (err) {
        const name = (err as { name?: unknown } | null)?.name;
        if (name === "TimeoutError" || name === "AbortError") throw err;
        throw new VoyageError("Voyage returned a body that is not JSON", "bad_response", res.status, { cause: err });
      }
    }

    // 429 (rate limit) and 5xx are worth waiting for; 400/401 never fix themselves, so they fail
    // on the first try.
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= delays.length) {
      throw new VoyageError(`Voyage ${res.status}: ${(await res.text()).slice(0, 300)}`, res.status === 429 ? "rate_limited" : "http", res.status);
    }
    await sleep(delays[attempt]!);
  }
}
