// The one place the search page gets its model client for reading a sentence. PR 9c; the real
// clients PR 9b.
//
//   LLM_MODE=replay        → the replay reader over fixtures/llm/query-parse.json. Needs no key and
//                            never reaches the network; a sentence with no recording fails loudly.
//   LLM_MODE unset or live → with ANTHROPIC_API_KEY, the Anthropic client; without it, null.
//
// Null means the page reads no sentence at all: no cache read, no limit, no notice, exactly as PR 7
// built it, because "not configured" is not a failure a visitor should read about on every search.
// An LLM_MODE this code doesn't know throws (mode.ts): a mistyped deploy setting should be loud,
// not quietly turn the model off.
//
// It reads only the server's environment, never the request: nothing a visitor sends can choose a
// client. Tests hand a fake to `readSentence` directly; the tests of this file pin the wiring
// (client-from-env.test.ts), since no fake covers it.

import path from "node:path";
import { liveLlmClient, type LlmClient } from "../budget";
import { llmModeFrom } from "../mode";
import { readRecordingFile, replayClient, type RecordingFile } from "../replay";
import { PARSE_TIMEOUT_MS } from "./parse-query";
import type { ParseRequest, ParseResponse } from "./request";

type Env = Readonly<Record<string, string | undefined>>;

export type ParseClient = LlmClient<ParseRequest, ParseResponse>;

/**
 * The recorded parses replay serves: the home page's examples, the filter gold set, the fixture gold
 * set. Anchored at the working directory in one static expression: a path the bundler can't follow
 * (path.resolve of a variable) made Next trace the whole project into the server build.
 */
export const PARSE_RECORDINGS_FILE = path.join(process.cwd(), "fixtures", "llm", "query-parse.json");

let recordings: { file: string; data: RecordingFile } | null = null;

/** Read once per process; the file is committed and does not change while the server runs. */
function parseRecordings(file: string): RecordingFile {
  if (recordings?.file !== file) recordings = { file, data: readRecordingFile(file) };
  return recordings.data;
}

export interface ParseClientOptions {
  /** Tests only: a fake fetch for the live client, so no test reaches the network. */
  fetch?: typeof fetch;
  /**
   * Scripts only: the live client's own deadline, for a measurement that must see a slow answer
   * whole (scripts/parse-measure.ts a5). The page always gets PARSE_TIMEOUT_MS.
   */
  timeoutMs?: number;
}

let live: { key: string; client: ParseClient } | null = null;

/** The client for `parseQuery`, or null when the server can't call the model. */
export function parseClientFromEnv(env: Env, opts: ParseClientOptions = {}): ParseClient | null {
  if (llmModeFrom(env) === "replay") {
    return replayClient<ParseRequest, ParseResponse>(parseRecordings(PARSE_RECORDINGS_FILE).recordings);
  }
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return null;
  if (opts.fetch || opts.timeoutMs) {
    return liveLlmClient<ParseRequest, ParseResponse>({ apiKey, timeoutMs: opts.timeoutMs ?? PARSE_TIMEOUT_MS, ...(opts.fetch ? { fetch: opts.fetch } : {}) });
  }
  // One client per key, not one per render: the page asks twice per search (readsSentences, then
  // readSentence), and a new key (a rotation) gets a new client.
  if (live?.key !== apiKey) live = { key: apiKey, client: liveLlmClient<ParseRequest, ParseResponse>({ apiKey, timeoutMs: PARSE_TIMEOUT_MS }) };
  return live.client;
}
