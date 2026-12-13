// The one place the search page gets its model client for reading a sentence. PR 9c.
//
// Today there is none: the Anthropic SDK and the real client arrive in PR 9b, and until then this
// returns null and the page reads no sentence at all. No cache read, no limit, no notice: the page
// behaves exactly as PR 7 built it, because "not configured" is not a failure a visitor should read
// about on every search. It reads only the server's environment, never the request: nothing a
// visitor sends can choose a client. Tests hand a fake to `readSentence` directly.

import type { LlmClient } from "../budget";
import type { ParseRequest, ParseResponse } from "./request";

type Env = Readonly<Record<string, string | undefined>>;

export type ParseClient = LlmClient<ParseRequest, ParseResponse>;

/** The client for `parseQuery`, or null when the server can't call the model. PR 9b fills this in. */
export function parseClientFromEnv(env: Env): ParseClient | null {
  void env;
  return null;
}
