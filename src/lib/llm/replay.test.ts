// What a recording keeps of a response, and how the replay reader answers. Pure, no database. PR 9b.

import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { recordingKey } from "./mode";
import { readRecordingFile, recordableResponse, replayClient, ReplayMissError, writeRecordingFile } from "./replay";
import type { LlmResponse } from "./budget";

const response = {
  id: "msg_01SECRETLOOKINGID",
  _request_id: "req_01SECRETLOOKINGID",
  type: "message",
  role: "assistant",
  model: "claude-haiku-5-5",
  content: [
    { type: "thinking", thinking: "", signature: "EqQBCkYIBxgCKkB-opaque" },
    { type: "text", text: "{}" },
  ],
  stop_reason: "end_turn",
  stop_sequence: null,
  stop_details: null,
  usage: { input_tokens: 3_620, output_tokens: 120, service_tier: "standard" },
  container: null,
} as unknown as LlmResponse;

describe("recordableResponse", () => {
  it("keeps the body's known fields and drops ids, signatures and anything unknown", () => {
    const r = recordableResponse(response) as Record<string, unknown>;
    expect(Object.keys(r).sort()).toEqual(["content", "model", "role", "stop_details", "stop_reason", "stop_sequence", "type", "usage"]);
    expect(JSON.stringify(r)).not.toMatch(/msg_|req_|signature|opaque/);
    expect(r.content).toEqual([
      { type: "thinking", thinking: "" },
      { type: "text", text: "{}" },
    ]);
    expect(r.usage).toEqual({ input_tokens: 3_620, output_tokens: 120, service_tier: "standard" });
  });

  it("does not change the response it was given", () => {
    const before = JSON.stringify(response);
    recordableResponse(response);
    expect(JSON.stringify(response)).toBe(before);
  });
});

describe("replayClient", () => {
  const params = { model: "claude-haiku-5-5", max_tokens: 10, system: "s" };
  const recordings = { [recordingKey(params)]: { label: "s", response: recordableResponse(response) } };

  it("answers a recorded request with a copy of its recording", async () => {
    const client = replayClient(recordings);
    const a = await client.messages.create(params, { maxRetries: 0 });
    const b = await client.messages.create({ ...params }, { maxRetries: 0 });
    expect(a).toEqual(recordings[recordingKey(params)]!.response);
    expect(a).not.toBe(b);
  });

  it("throws ReplayMissError for any other request, with the key and not the request", async () => {
    const client = replayClient(recordings);
    const other = { ...params, system: "a sentence nobody recorded" };
    const err = await client.messages.create(other, { maxRetries: 0 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ReplayMissError);
    expect((err as ReplayMissError).key).toBe(recordingKey(other));
    expect((err as Error).message).not.toContain("nobody recorded");
  });

  it("honours an aborted signal", async () => {
    const client = replayClient(recordings);
    await expect(client.messages.create(params, { maxRetries: 0, signal: AbortSignal.abort() })).rejects.toThrow();
  });
});

describe("the recording file", () => {
  it("round-trips, keys sorted", () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "ai9b-replay-")), "r.json");
    const k1 = "f".repeat(64);
    const k2 = "0".repeat(64);
    writeRecordingFile(file, { version: 1, recordings: { [k1]: { label: "b", response: recordableResponse(response) }, [k2]: { label: "a", response: recordableResponse(response) } } });
    expect(Object.keys(readRecordingFile(file).recordings)).toEqual([k2, k1]);
    expect(readFileSync(file, "utf8").endsWith("\n")).toBe(true);
  });

  it("refuses a key that is not a sha256", () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "ai9b-replay-")), "r.json");
    expect(() => writeRecordingFile(file, { version: 1, recordings: { "not-a-key": { label: "x", response: recordableResponse(response) } } })).toThrow();
  });
});
