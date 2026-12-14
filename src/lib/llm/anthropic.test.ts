// The hand-written request and response types of the parse (parse/request.ts) against the SDK's own,
// at compile time: `pnpm typecheck` fails if they drift apart. PR 9b. (Checked by hand that a wrong
// pairing fails the typecheck: see the PR's Evidence.)
//
// And `openTelemetry: false` at run time (CTO review of PR 9b, round 1). The SDK finds an
// application's tracer provider through the OpenTelemetry API's global registry
// (`Symbol.for("opentelemetry.js.api.1")`, read by `registered()` in the SDK's internal/tracing.js),
// so a fake provider placed there is what a real app's would be. A plain SDK client, the positive
// control, starts a span on it; ours starts none. Both use a fake fetch: no request leaves.

// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- the positive control needs a plain SDK client, with a fake fetch
import Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, expectTypeOf, it } from "vitest";
import { liveLlmClient } from "./budget";
import { buildAnswerRequest } from "./match/answer-request";
import { buildProfileRequest } from "./match/profile";
import type { MatchResponse } from "./match/response";
import { matchJob } from "./match/test-support";
import { buildParseRequest, type ParseRequest, type ParseResponse } from "./parse/request";

describe("the parse's types and the SDK's", () => {
  it("the request is a valid non-streaming Messages request", () => {
    expectTypeOf(buildParseRequest("q")).toExtend<Anthropic.MessageCreateParamsNonStreaming>();
  });

  it("the SDK's Message is a ParseResponse, usage.iterations included", () => {
    expectTypeOf<Anthropic.Message>().toExtend<ParseResponse>();
  });
});

// The match's two calls (PR 10b): the profile goes through messages.create, the answer through
// beta.messages.create (anthropic.ts), so each request and response is checked against its own.
describe("the match's types and the SDK's", () => {
  const job = matchJob(1);
  it("the profile request is a valid Messages request, and the SDK's Message is a MatchResponse", () => {
    expectTypeOf(buildProfileRequest("cv")).toExtend<Anthropic.MessageCreateParamsNonStreaming>();
    expectTypeOf<Anthropic.Message>().toExtend<MatchResponse>();
  });

  it("the answer request is a valid beta Messages request, and the SDK's BetaMessage is a MatchResponse", () => {
    expectTypeOf(buildAnswerRequest([job], "cv", "claude-opus-5-5")).toExtend<Anthropic.Beta.MessageCreateParamsNonStreaming>();
    expectTypeOf<Anthropic.Beta.BetaMessage>().toExtend<MatchResponse>();
  });
});

describe("no spans: openTelemetry false", () => {
  const REGISTRY = Symbol.for("opentelemetry.js.api.1");
  const g = globalThis as Record<symbol, unknown>;
  const started: string[] = [];
  let before: unknown;

  const span = {
    spanContext: () => ({ traceId: "1".repeat(32), spanId: "1".repeat(16), traceFlags: 1 }),
    setAttribute: () => span,
    setAttributes: () => span,
    addEvent: () => span,
    addLink: () => span,
    addLinks: () => span,
    setStatus: () => span,
    updateName: () => span,
    recordException: () => {},
    isRecording: () => true,
    end: () => {},
  };
  const provider = {
    getTracer: () => ({
      startSpan: (name: string) => {
        started.push(name);
        return span;
      },
    }),
  };
  const answer = {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    content: [{ type: "text", text: "{}" }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  };
  const fetchOk = (async () => new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;

  beforeEach(() => {
    started.length = 0;
    before = g[REGISTRY];
    g[REGISTRY] = { version: "1.9.0", trace: provider };
  });
  afterEach(() => {
    g[REGISTRY] = before;
  });

  it("a plain SDK client starts a span on the registered provider: the check can see one", async () => {
    const plain = new Anthropic({ apiKey: "test-key", baseURL: "https://api.anthropic.com", maxRetries: 0, logLevel: "off", fetch: fetchOk });
    await plain.messages.create(buildParseRequest("q") as unknown as Anthropic.MessageCreateParamsNonStreaming);
    expect(started.length).toBeGreaterThan(0);
  });

  it("our client starts none", async () => {
    const client = liveLlmClient<ParseRequest, ParseResponse>({ apiKey: "test-key", timeoutMs: 2_500, fetch: fetchOk });
    await client.messages.create(buildParseRequest("q"), { maxRetries: 0 });
    expect(started).toEqual([]);
  });
});
