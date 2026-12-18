// The daily example's store: table match_examples on the app database (PR 10l, PRD 006 option b).
//
// Why a table and not a file: on Vercel the deployment's files are fixed at build time, so a file
// the daily run wrote at runtime would be seen by that one function instance only, and lost with it.
// The app database is the one place every instance (and the next deployment) reads the same row.
//
// One row per UTC day (`day` is unique). The page reads the newest; the cron route writes. Rows are
// kept: one measured row is 53 KB of packed JSON, 23 KB on disk after Postgres compresses it,
// so ~8.5 MB a year (PR 10l body). Nothing here deletes.

import type { Sql } from "postgres";
import { connect, type DbHandle } from "../../db/client";
import { resolveAppDatabaseUrl } from "../../db/config";
import { packStrings, type ExampleFile } from "./example";

type Env = Readonly<Record<string, string | undefined>>;

/** The UTC calendar day of an instant, as Postgres' `date` text: "2026-12-15". */
export const utcDayOf = (d: Date): string => d.toISOString().slice(0, 10);

/** The newest stored example, as stored (packed JSON), or null when the table is empty. Throws on a database error. */
export async function readNewestExample(sql: Sql): Promise<unknown> {
  const rows = await sql<{ body: unknown }[]>`select body from match_examples order by day desc, made_at desc limit 1`;
  return rows[0]?.body ?? null;
}

/** Whether a row exists for this UTC day ("2026-12-15"). */
export async function storedExampleFor(sql: Sql, day: string): Promise<boolean> {
  const rows = await sql`select 1 from match_examples where day = ${day}::date limit 1`;
  return rows.length > 0;
}

/**
 * Stores the example under the UTC day of its madeAt. False when that day already has one: the
 * first stays (insert … on conflict do nothing, so two overlapping runs can't both write).
 */
export async function saveExample(sql: Sql, file: ExampleFile): Promise<boolean> {
  const day = utcDayOf(new Date(file.madeAt));
  // JSON.stringify(…)::jsonb, as parse-query.ts writes query_cache: drizzle's `connect` replaces
  // postgres.js' serialisers, and sql.json() fails through it.
  const rows = await sql`
    insert into match_examples (made_at, day, body)
    values (${file.madeAt}::timestamptz, ${day}::date, ${JSON.stringify(packStrings(file))}::jsonb)
    on conflict (day) do nothing
    returning id`;
  return rows.length > 0;
}

let handle: DbHandle | null = null;

/**
 * The page's own small pool on the app database. Short limits: a database that is down must cost
 * the page a moment and then the fallback, not postgres.js' default 30 s wait for a connection.
 */
export function exampleSql(env: Env): Sql {
  handle ??= connect(resolveAppDatabaseUrl(env), {
    max: 1,
    connectTimeoutSeconds: 2,
    queueTimeoutSeconds: 3,
    statementTimeoutMs: 2_000,
    applicationName: "jobs-rag app: match example",
  });
  return handle.sql;
}
