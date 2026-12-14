// Replay (spec §20.3): recorded real responses served through the same `LlmClient` interface the
// live client has, so `LLM_MODE=replay` runs `callClaude` (reserve, send, settle) and every line of
// validation and mapping for real, with no key and no network. PR 9b, lesson 10.
//
// A recording is found by `recordingKey(params)`, the hash of the whole request body (mode.ts). A
// changed prompt, schema or model makes every old recording miss, and a miss throws: replay never
// answers a request it did not record, and never falls through to the network.
//
// What a recording file holds, and nothing else: per request, a label (the synthetic query, so a
// reader can see what was recorded and a test can rebuild the key) and the response body minus
// three things: no `id` (a message id is a request id), no thinking `signature` (an opaque value
// tied to the account that made the call), and of course no headers, which the SDK never puts in
// the body. The key never appears anywhere: it is a request header.

import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import type { LlmParams, LlmRequestOptions, LlmResponse } from "./budget";
import { recordingKey, type ReplayClient } from "./mode";

/** Thrown for a request with no recording. Carries the key, never the request. */
export class ReplayMissError extends Error {
  readonly key: string;
  constructor(key: string) {
    super(`LLM_MODE=replay: no recording for request ${key.slice(0, 12)}; record it with a live run`);
    this.name = "ReplayMissError";
    this.key = key;
  }
}

const recordedResponseSchema = z.looseObject({
  model: z.string(),
  stop_reason: z.string().nullable(),
  content: z.array(z.looseObject({ type: z.string() })),
  usage: z.looseObject({ input_tokens: z.number(), output_tokens: z.number() }),
});

const recordingFileSchema = z.object({
  version: z.literal(1),
  recordings: z.record(z.string().regex(/^[0-9a-f]{64}$/), z.object({ label: z.string(), response: recordedResponseSchema })),
});

export type RecordingFile = z.infer<typeof recordingFileSchema>;
export type Recording = RecordingFile["recordings"][string];

/** Response fields a recording may hold. Anything else the API adds later is left out. */
const KEPT_FIELDS = ["type", "role", "model", "content", "stop_reason", "stop_sequence", "stop_details", "usage"] as const;

/** The response body as a recording keeps it: no id, no thinking signatures, no unknown fields. */
export function recordableResponse(response: LlmResponse): Recording["response"] {
  const src = response as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of KEPT_FIELDS) if (src[k] !== undefined) out[k] = structuredClone(src[k]);
  out.content = (Array.isArray(out.content) ? out.content : []).map((block: Record<string, unknown>) => {
    if (block.type !== "thinking" && block.type !== "redacted_thinking") return block;
    // The text of a thinking block is empty by default on Haiku 5.5; the signature is dropped.
    return { type: block.type, thinking: typeof block.thinking === "string" ? block.thinking : "" };
  });
  return recordedResponseSchema.parse(out);
}

export function readRecordingFile(file: string): RecordingFile {
  return recordingFileSchema.parse(JSON.parse(readFileSync(file, "utf8")));
}

/** Writes a recording file with keys sorted, so a re-record shows as a small diff. */
export function writeRecordingFile(file: string, data: RecordingFile): void {
  const sorted = Object.fromEntries(Object.entries(data.recordings).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(file, `${JSON.stringify(recordingFileSchema.parse({ version: 1, recordings: sorted }), null, 2)}\n`);
}

/** A client that answers from recordings only. A request it has no recording for throws. */
export function replayClient<P extends LlmParams, R extends LlmResponse>(recordings: RecordingFile["recordings"]): ReplayClient<P, R> {
  return {
    messages: {
      async create(params: P, options: LlmRequestOptions): Promise<R> {
        options.signal?.throwIfAborted();
        const key = recordingKey(params);
        const hit = Object.hasOwn(recordings, key) ? recordings[key] : undefined;
        if (!hit) {
          // Said here as well as thrown: parseQuery turns every client error into the page's quiet
          // "no filters" fallback, and a missing recording is a setup mistake someone must see. The
          // message holds a prefix of the hash, never the request.
          const miss = new ReplayMissError(key);
          console.error(miss.message);
          throw miss;
        }
        return structuredClone(hit.response) as unknown as R;
      },
    },
  };
}
