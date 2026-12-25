// The match's numbers that the match page prints, in one browser-safe file. PR 10d.
//
// The wait says "it gives up after 15 seconds", the failures say "no answer after 60 s" and "the
// output limit of 8,000 tokens" (design 10 handoff 3.9: every time on that screen comes from a
// constant). The page is a client component and can't import match.ts (the database, the ledger,
// the search client), so the constants live here and match.ts, profile.ts, answer-request.ts and
// search/client.ts re-export them: one value, read by the code that runs and by the page.
//
// Imports nothing (constants.test.ts walks the imports, as wire.test.ts does for wire.ts).

/**
 * The search client's timeout for one request to the search service. Three run together in a match,
 * and each that comes back unavailable runs once more (retrieve.ts, issue #179).
 */
export const REMOTE_TIMEOUT_MS = 5_000;

/** Not in the spec. Haiku answers a parse in about a second; a CV is ~4k tokens in (spec §9 table). */
export const PROFILE_TIMEOUT_MS = 15_000;
/**
 * How long a match waits for the ads' residence passages (PR 10q), started after the search. They are
 * extra: past this the match goes on without them. The read took 29 ms at p95 on the pilot (5ag).
 */
export const RESIDENCE_TIMEOUT_MS = 1_500;

/** Spec §9.5. */
export const ANSWER_TIMEOUT_MS = 60_000;
/**
 * The longest a match can take with every step at its limit: the profile, the three searches (run
 * together, each bounded by REMOTE_TIMEOUT_MS) and their one retry round, and the answer, plus
 * 5 s for the limit and ledger queries and the residence passages (RESIDENCE_TIMEOUT_MS of it). The route's maxDuration is checked against it (route.test.ts).
 */
export const MATCH_WORST_CASE_MS = PROFILE_TIMEOUT_MS + 2 * REMOTE_TIMEOUT_MS + ANSWER_TIMEOUT_MS + 5_000;

/** The jobs a match reads at most (retrieve.ts): the result says "the 8 open jobs closest". */
export const MATCH_JOBS = 8;

export const PROFILE_MODEL = "claude-haiku-5-5";
export const ANSWER_MAX_TOKENS = 8_000;
