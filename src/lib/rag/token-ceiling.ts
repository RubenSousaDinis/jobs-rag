// The token ceiling: what every run recorded in this database may total. PR 11a; lesson 03.
//
// Each run already has its own cap (`--max-tokens`), but nothing stopped the sum: a daily crawl
// with a modest cap still drains the free allowance given enough days. So a run that would embed
// also reads `sum(crawl_runs.embed_tokens)` while it holds the crawl lock (no other run can spend
// between the read and the run) and lowers its cap to what is left under VOYAGE_TOKEN_CEILING.
//
// The sum is a lower bound of what the Voyage account spent. Not in it: query embeddings (the
// search service, `pnpm search`, `pnpm eval`) and runs on other databases. So the ceiling is set
// from the team's running total, minus those, minus room for query embeddings.
//
// Pure: parsing and arithmetic only. The sum is read by store.ts `sumRunTokens`.

export const CEILING_ENV = "VOYAGE_TOKEN_CEILING";

export const LOWER_BOUND_NOTE =
  "The recorded sum is a lower bound of what the Voyage account spent: query embeddings and runs on other databases are not in it.";

export class CeilingConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CeilingConfigError";
  }
}

/** VOYAGE_TOKEN_CEILING as a positive integer (underscores allowed). Required: there is no default. */
export function parseCeiling(env: Record<string, string | undefined>): number {
  const raw = env[CEILING_ENV]?.trim();
  if (!raw) {
    throw new CeilingConfigError(
      `${CEILING_ENV} is not set: a run that embeds needs the most Voyage tokens all runs recorded in this ` +
        `database may total (for example 150_000_000 minus what was spent elsewhere). ${LOWER_BOUND_NOTE}`,
    );
  }
  const n = Number(raw.replace(/_/g, ""));
  if (!Number.isSafeInteger(n) || n < 1) throw new CeilingConfigError(`${CEILING_ENV} must be a positive integer`);
  return n;
}

export interface CeilingCap {
  /** The cap this run may spend: the smaller of its own cap and what is left under the ceiling. */
  cap: number;
  /** Tokens left under the ceiling before this run (never negative). */
  left: number;
  /** True when the ceiling, not the run's own cap, sets `cap`. */
  limitedByCeiling: boolean;
}

export function capUnderCeiling(runCap: number, recorded: number, ceiling: number): CeilingCap {
  const left = Math.max(0, ceiling - recorded);
  return { cap: Math.min(runCap, left), left, limitedByCeiling: left < runCap };
}

export function describeCeiling(recorded: number, ceiling: number): string {
  const fmt = (n: number) => n.toLocaleString("en-US");
  return `${CEILING_ENV} ${fmt(ceiling)}; crawl_runs records ${fmt(recorded)} tokens, ${fmt(Math.max(0, ceiling - recorded))} left`;
}
