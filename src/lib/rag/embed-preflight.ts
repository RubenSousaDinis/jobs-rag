// What a run needs before it may embed, decided before it connects to anything. PR 11a.
//
// `pnpm crawl` and `pnpm embed` both call these, first thing, so a run that would spend Voyage
// tokens never starts without a budget (`--max-tokens`) and a ceiling (VOYAGE_TOKEN_CEILING,
// token-ceiling.ts), and a run that can't spend any (no key, `--no-embed`, `--dry-run`) needs
// neither. Pure: the environment and the parsed flags in, the decision or a config error out.

import { CeilingConfigError, parseCeiling } from "./token-ceiling";

/** A run configured so it must not start. Printed as one line, without a stack (exit 1). */
export class EmbedConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmbedConfigError";
  }
}

/** True for the errors a script prints as their message alone: a setting is missing or wrong. */
export const isConfigError = (err: unknown): err is Error => err instanceof EmbedConfigError || err instanceof CeilingConfigError;

type Env = Record<string, string | undefined>;

export interface CrawlEmbedFlags {
  noEmbed: boolean;
  dryRun: boolean;
  maxTokens: number | null;
}

export interface CrawlEmbedPlan {
  /** The key to build an embedder from, or null: the crawl writes new chunks pending. */
  apiKey: string | null;
  /** Required whenever the run would embed (a key, no `--no-embed`, not a dry run); else null. */
  tokenCeiling: number | null;
}

export function crawlEmbedPlan(env: Env, flags: CrawlEmbedFlags): CrawlEmbedPlan {
  if (flags.noEmbed && flags.maxTokens !== null) throw new EmbedConfigError("--max-tokens and --no-embed contradict each other");
  const key = env.VOYAGE_API_KEY?.trim() || null;
  const apiKey = flags.noEmbed ? null : key;
  // A dry run builds no request to Voyage, so it needs neither a budget nor a ceiling.
  if (apiKey === null || flags.dryRun) return { apiKey, tokenCeiling: null };
  if (flags.maxTokens === null) {
    throw new EmbedConfigError(
      "VOYAGE_API_KEY is set, so this crawl would embed: give it a budget with --max-tokens N " +
        "(see `pnpm embed --dry-run` for an estimate), or pass --no-embed.",
    );
  }
  return { apiKey, tokenCeiling: parseCeiling(env) };
}

export interface BackfillPlan {
  apiKey: string;
  tokenCeiling: number;
}

/** A real `pnpm embed --max-tokens N` run: the key, then the ceiling. Dry runs and exports skip this. */
export function backfillPlan(env: Env): BackfillPlan {
  const apiKey = env.VOYAGE_API_KEY?.trim();
  if (!apiKey) throw new EmbedConfigError("VOYAGE_API_KEY is not set: a real run needs it (try --dry-run)");
  return { apiKey, tokenCeiling: parseCeiling(env) };
}
