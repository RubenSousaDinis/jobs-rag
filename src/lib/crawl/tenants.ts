// The list of boards to crawl (spec §5.1). PR 3; lesson 01.
//
// Two sources, both only ever *add* rows:
// - openroles' tenant list (MIT, credited in NOTICE): its `live` slugs, `source = 'openroles'`;
// - `seeds/ashby-extra.txt`: slugs added by hand, `source = 'seed'`.
// An existing row is never changed: openroles calling a board `dead` deletes nothing and kills
// nothing here. Only this app's own crawl decides that (spec §5.3, §5.5). So a second sync with
// the same inputs inserts nothing.

import type { Sql } from "postgres";
import { z } from "zod";

export const TENANTS_URL = "https://raw.githubusercontent.com/datascry/openroles/main/data/tenants/ashby.json";

const tenantSchema = z.object({ slug: z.string(), status: z.string() });

export interface ParsedTenants {
  live: string[];
  /** Rows openroles marks anything but `live`: not inserted. */
  notLive: number;
  invalid: number;
}

/**
 * openroles' JSON → its live slugs, trimmed, deduplicated, sorted. Rows that don't parse are
 * counted, not fatal; a body that isn't an array is.
 */
export function parseTenants(body: unknown): ParsedTenants {
  if (!Array.isArray(body)) throw new Error("tenant list: expected a JSON array");
  const live = new Set<string>();
  let notLive = 0;
  let invalid = 0;
  for (const raw of body) {
    const parsed = tenantSchema.safeParse(raw);
    const slug = parsed.success ? parsed.data.slug.trim() : "";
    if (!parsed.success || !isPlausibleSlug(slug)) {
      invalid++;
      continue;
    }
    if (parsed.data.status === "live") live.add(slug);
    else notLive++;
  }
  return { live: [...live].sort(), notLive, invalid };
}

/** A board name goes into a URL path: no slashes, no whitespace, nothing empty or huge. */
export function isPlausibleSlug(slug: string): boolean {
  return slug.length > 0 && slug.length <= 200 && !/[\s/\\?#]/.test(slug);
}

/** `seeds/ashby-extra.txt`: one slug per line; `#` starts a comment; blank lines ignored. */
export function parseSeeds(text: string): string[] {
  const slugs = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const slug = line.replace(/#.*$/, "").trim();
    if (!slug) continue;
    if (!isPlausibleSlug(slug)) throw new Error(`seeds: not a board slug: ${JSON.stringify(slug)}`);
    slugs.add(slug);
  }
  return [...slugs].sort();
}

export interface SyncResult {
  openrolesInserted: number;
  seedInserted: number;
  /** Slugs from either source already in `companies`: left exactly as they were. */
  alreadyKnown: number;
}

/**
 * Inserts the slugs that `companies` doesn't have yet. openroles goes first, so a slug in both
 * lists is recorded as `openroles`.
 */
export async function syncTenants(sql: Sql, openroles: readonly string[], seeds: readonly string[]): Promise<SyncResult> {
  return sql.begin(async (tx) => {
    const t = tx as unknown as Sql;
    const insert = async (slugs: readonly string[], source: "openroles" | "seed") => {
      if (slugs.length === 0) return 0;
      const rows = await t`
        insert into companies (slug, source)
        select s, ${source} from unnest(${slugs}::text[]) as s
        on conflict (slug) do nothing
        returning slug`;
      return rows.length;
    };
    const openrolesInserted = await insert(openroles, "openroles");
    const seedInserted = await insert(seeds, "seed");
    const distinct = new Set([...openroles, ...seeds]).size;
    return { openrolesInserted, seedInserted, alreadyKnown: distinct - openrolesInserted - seedInserted };
  }) as Promise<SyncResult>;
}
