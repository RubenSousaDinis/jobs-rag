// The replay seam: LLM_MODE and the key a recording is found by. PR 9a.

import { describe, expect, it } from "vitest";
import { llmModeFrom, recordingKey } from "./mode";
import { buildParseRequest } from "./parse/request";

describe("llmModeFrom", () => {
  it("is live when unset or blank, replay when asked", () => {
    expect(llmModeFrom({})).toBe("live");
    expect(llmModeFrom({ LLM_MODE: " " })).toBe("live");
    expect(llmModeFrom({ LLM_MODE: "replay" })).toBe("replay");
    expect(llmModeFrom({ LLM_MODE: "live" })).toBe("live");
  });
  it("refuses a value it doesn't know, instead of silently calling the API", () => {
    expect(() => llmModeFrom({ LLM_MODE: "record" })).toThrow(/LLM_MODE/);
  });
});

describe("recordingKey", () => {
  it("does not depend on key order", () => {
    expect(recordingKey({ model: "m", max_tokens: 1 })).toBe(recordingKey({ max_tokens: 1, model: "m" } as never));
  });
  it("changes with the query, and so with any change to the request", () => {
    expect(recordingKey(buildParseRequest("remote rust"))).not.toBe(recordingKey(buildParseRequest("remote go")));
    expect(recordingKey(buildParseRequest("remote rust"))).toBe(recordingKey(buildParseRequest("remote rust")));
  });
});
