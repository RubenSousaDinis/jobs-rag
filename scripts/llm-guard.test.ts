// The fences of scripts that call Claude (PR 9b): the Voyage key is gone from the environment and no
// request leaves for any host but api.anthropic.com. This file loads the guard, which patches this
// worker's fetch; vitest runs each test file in its own worker, so no other file sees it.
// No request is sent: the blocked ones are refused before they leave, and the allowed host is not
// called here.

import { describe, expect, it, vi } from "vitest";

describe("llm-guard", () => {
  it("removes VOYAGE_API_KEY and refuses every host but api.anthropic.com", async () => {
    vi.stubEnv("VOYAGE_API_KEY", "pa-test-not-a-key");
    const before = globalThis.fetch;
    const { blockedRequests } = await import("./llm-guard");
    expect(process.env.VOYAGE_API_KEY).toBeUndefined();
    expect(globalThis.fetch).not.toBe(before);
    await expect(fetch("https://api.voyageai.com/v1/embeddings", { method: "POST" })).rejects.toThrow(/blocked a request to api\.voyageai\.com/);
    await expect(fetch(new URL("https://example.com/"))).rejects.toThrow(/blocked/);
    expect(blockedRequests).toEqual(["api.voyageai.com", "example.com"]);
    vi.unstubAllEnvs();
  });
});
