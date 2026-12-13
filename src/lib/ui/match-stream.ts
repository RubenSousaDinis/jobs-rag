// Reading `POST /api/match`'s answer in the browser: newline-delimited JSON, each line checked
// against wire.ts, the contract. PR 10d.
//
// A line that is not JSON, or does not parse with the schema, is not guessed at: the page treats it
// as a fault of ours (handoff state 30) and stops reading.

import { matchLineSchema, type MatchLine } from "../llm/match/wire";

export type ParsedLine = { ok: true; line: MatchLine } | { ok: false };

export function parseLine(text: string): ParsedLine {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false };
  }
  const parsed = matchLineSchema.safeParse(raw);
  return parsed.success ? { ok: true, line: parsed.data } : { ok: false };
}

/** The body's lines as they arrive, without their newline; empty lines are skipped. */
export async function* ndjsonLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let at: number;
      while ((at = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, at);
        buffer = buffer.slice(at + 1);
        if (line.trim()) yield line;
      }
      if (done) break;
    }
    if (buffer.trim()) yield buffer;
  } finally {
    reader.releaseLock();
  }
}
