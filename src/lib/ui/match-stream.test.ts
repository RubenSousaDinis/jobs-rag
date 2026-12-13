// The browser's reader of `POST /api/match`: each line checked against wire.ts, and the NDJSON split
// across chunks. PR 10d, CTO review round 1.

import { describe, expect, it } from "vitest";
import { ndjsonLines, parseLine } from "./match-stream";

describe("parseLine", () => {
  it("a wire line parses", () => {
    expect(parseLine(JSON.stringify({ type: "step", step: "profile", state: "started" }))).toEqual({ ok: true, line: { type: "step", step: "profile", state: "started" } });
  });
  it.each([
    ["not JSON", "{nope"],
    ["an outcome with only a status", JSON.stringify({ type: "outcome", outcome: { status: "matched" }, counted: true })],
    ["an unknown step", JSON.stringify({ type: "step", step: "searching", state: "started" })],
    ["a bare value", "42"],
  ])("%s: refused", (_n, text) => {
    expect(parseLine(text)).toEqual({ ok: false });
  });
});

describe("ndjsonLines", () => {
  it("joins a line split across chunks, skips empty lines, keeps a last line without a newline", async () => {
    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const part of ['{"a":', '1}\n\n{"b"', ":2}\n", '{"c":3}']) c.enqueue(enc.encode(part));
        c.close();
      },
    });
    const out: string[] = [];
    for await (const l of ndjsonLines(body)) out.push(l);
    expect(out).toEqual(['{"a":1}', '{"b":2}', '{"c":3}']);
  });
});
