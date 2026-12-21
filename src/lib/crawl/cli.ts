// `pnpm crawl`'s arguments, and the `--boards` list checked against `companies`. PR 3; the board
// list is PR 13c (#199): a fork crawls a few boards it chose instead of `--limit N` boards in
// md5(slug) order. The script (scripts/crawl.ts) stays a thin shell around these.

import path from "node:path";
import type { Sql } from "postgres";
import { isPlausibleSlug } from "./tenants";

export interface CrawlArgs {
  limit: number | null;
  dryRun: boolean;
  fixtures: string | null;
  /** Only these boards (slugs from `companies`). Null: every non-blocked board, as before. */
  boards: string[] | null;
  maxTokens: number | null;
  noEmbed: boolean;
  refetch: boolean;
}

export const CRAWL_USAGE =
  "usage: pnpm crawl [--limit N] [--boards a,b] [--dry-run] [--refetch] [--fixtures <dir>] [--max-tokens N | --no-embed]";

export function parseCrawlArgs(argv: readonly string[]): CrawlArgs {
  const args: CrawlArgs = {
    limit: null,
    dryRun: false,
    fixtures: null,
    boards: null,
    maxTokens: null,
    noEmbed: false,
    refetch: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--refetch") args.refetch = true;
    else if (a === "--limit") {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1) throw new Error("--limit needs a positive integer");
      args.limit = n;
    } else if (a === "--boards") {
      const slugs = [...new Set((argv[++i] ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
      if (slugs.length === 0) throw new Error("--boards needs one or more board slugs, comma-separated");
      const bad = slugs.find((s) => !isPlausibleSlug(s));
      if (bad !== undefined) throw new Error(`--boards: not a board slug: ${JSON.stringify(bad)}`);
      args.boards = slugs;
    } else if (a === "--fixtures") {
      const dir = argv[++i];
      if (!dir) throw new Error("--fixtures needs a directory");
      args.fixtures = path.resolve(dir);
    } else if (a === "--max-tokens") {
      const n = Number(argv[++i]?.replace(/_/g, ""));
      if (!Number.isInteger(n) || n < 1) throw new Error("--max-tokens needs a positive integer");
      args.maxTokens = n;
    } else if (a === "--no-embed") args.noEmbed = true;
    else throw new Error(`unknown argument: ${a}\n${CRAWL_USAGE}`);
  }
  if (args.boards && args.fixtures) throw new Error("--boards and --fixtures can't be combined: a fixture run crawls its files");
  return args;
}

/** A `--boards` slug the run can't crawl. Printed as one line, like the embed settings errors. */
export class UnknownBoardsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnknownBoardsError";
  }
}

/**
 * The chosen boards, in the order given, once every one is a known, non-blocked company. Checked
 * before the run starts, so a typo costs no request and leaves no crawl_runs row. A slug is never
 * inserted here: `companies` is filled by `pnpm tenants:sync` (openroles plus seeds/ashby-extra.txt).
 */
export async function resolveBoards(sql: Sql, slugs: readonly string[]): Promise<string[]> {
  const rows = await sql<{ slug: string; status: string }[]>`
    select slug, status from companies where slug = any(${slugs as string[]}::text[])`;
  const status = new Map(rows.map((r) => [r.slug, r.status]));
  const unknown = slugs.filter((s) => !status.has(s));
  if (unknown.length > 0) {
    throw new UnknownBoardsError(
      `unknown board slug${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")}. ` +
        "Run `pnpm tenants:sync` first; a board missing from openroles' list goes in seeds/ashby-extra.txt " +
        "(the {slug} of https://jobs.ashbyhq.com/{slug}), then run it again.",
    );
  }
  const blocked = slugs.filter((s) => status.get(s) === "blocked");
  if (blocked.length > 0) throw new UnknownBoardsError(`--boards names a board taken down, status blocked: ${blocked.join(", ")}`);
  return [...slugs];
}
