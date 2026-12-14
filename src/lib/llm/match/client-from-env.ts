// The one place the match page and route get their model client from. PR 10c; the real clients
// PR 10b.
//
//   LLM_MODE=replay        → the replay reader over fixtures/llm/cv-match.json. Needs no key and
//                            never reaches the network; a request with no recording fails loudly.
//   LLM_MODE unset or live → with ANTHROPIC_API_KEY, the Anthropic client; without it, null, and
//                            the route refuses every match as `unavailable` (config) before any
//                            slot is taken, and the page hides its links.
//
// One client serves both calls of a match: the profile (Haiku) and the answer (Opus, through the
// SDK's beta namespace, anthropic.ts). The SDK's client-wide timeout fires whatever the caller's
// signal says, so it is the longer of the two deadlines, ANSWER_TIMEOUT_MS: the profile's
// PROFILE_TIMEOUT_MS comes from the signal match.ts gives that call. client-from-env.test.ts times
// both.
//
// It reads only the server's environment, never the request: nothing a visitor sends can choose a
// client. Tests hand a fake to the route's handler directly; the tests of this file pin the wiring.

import path from "node:path";
import { liveLlmClient } from "../budget";
import { llmModeFrom } from "../mode";
import { readRecordingFile, replayClient, type RecordingFile } from "../replay";
import { ANSWER_TIMEOUT_MS } from "./constants";
import type { MatchClient, MatchRequest } from "./match";
import type { MatchResponse } from "./response";

type Env = Readonly<Record<string, string | undefined>>;

/** The recorded matches replay serves. One static expression, so Next traces only this file. */
export const MATCH_RECORDINGS_FILE = path.join(process.cwd(), "fixtures", "llm", "cv-match.json");

let recordings: RecordingFile | null = null;

/** Read once per process; the file is committed and does not change while the server runs. */
function matchRecordings(): RecordingFile {
  recordings ??= readRecordingFile(MATCH_RECORDINGS_FILE);
  return recordings;
}

export interface MatchClientOptions {
  /** Tests only: a fake fetch for the live client, so no test reaches the network. */
  fetch?: typeof fetch;
  /** Tests and scripts only: the live client's own deadline. The app always gets ANSWER_TIMEOUT_MS. */
  timeoutMs?: number;
}

let live: { key: string; client: MatchClient } | null = null;

/** The client for `matchCv`, or null when the server can't call the model. */
export function matchClientFromEnv(env: Env, opts: MatchClientOptions = {}): MatchClient | null {
  if (llmModeFrom(env) === "replay") return replayClient<MatchRequest, MatchResponse>(matchRecordings().recordings);
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return null;
  if (opts.fetch || opts.timeoutMs) {
    return liveLlmClient<MatchRequest, MatchResponse>({ apiKey, timeoutMs: opts.timeoutMs ?? ANSWER_TIMEOUT_MS, ...(opts.fetch ? { fetch: opts.fetch } : {}) });
  }
  // One client per key, not one per request: the page and the route both ask, and a new key (a
  // rotation) gets a new client.
  if (live?.key !== apiKey) live = { key: apiKey, client: liveLlmClient<MatchRequest, MatchResponse>({ apiKey, timeoutMs: ANSWER_TIMEOUT_MS }) };
  return live.client;
}
