// How long the app waits for a limit check before treating the counter as unreachable. PR 7 set it
// in ui/server/search-limit.ts; PR 1b moved it here so a script (measure-cold-limit.ts) can read it
// without importing a `server-only` module.
export const LIMIT_TIMEOUT_MS = 1_500;
