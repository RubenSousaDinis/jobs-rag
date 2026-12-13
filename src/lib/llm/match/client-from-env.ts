// The one place the match route gets its model client from. PR 10c.
//
// Today there is none: the Anthropic SDK and the real client arrive in PR 10b, and until then this
// returns null and the route refuses every match as `unavailable` (config), before any slot is
// taken. It reads only the server's environment, never the request: nothing a visitor sends can
// choose a client, real or fake. Tests hand their fake client to the route's handler directly
// (src/lib/ui/server/match-route.ts), a seam no request reaches.

import type { MatchClient } from "./match";

type Env = Readonly<Record<string, string | undefined>>;

/** The client for `matchCv`, or null when the server can't call the model. PR 10b fills this in. */
export function matchClientFromEnv(env: Env): MatchClient | null {
  void env;
  return null;
}
