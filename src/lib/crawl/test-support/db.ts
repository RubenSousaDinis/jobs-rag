// A fresh, migrated database per test file, dropped afterwards, as src/lib/db/migrate.test.ts
// does. PR 3. Fails (never skips) when Postgres is unreachable, so a green run means it ran.

import { randomBytes } from "node:crypto";
import postgres, { type Sql } from "postgres";
import { connect } from "../../db/client";
import { resolveDatabaseUrl } from "../../db/config";
import { runMigrations } from "../../db/migrate";

export interface TestDatabase {
  url: string;
  sql: Sql;
  /** Empties every table the crawl touches. */
  reset(): Promise<void>;
  drop(): Promise<void>;
}

export async function createTestDatabase(prefix: string): Promise<TestDatabase> {
  const adminUrl = resolveDatabaseUrl(process.env);
  const name = `jobsrag_test_${prefix}_${randomBytes(4).toString("hex")}`;
  const u = new URL(adminUrl);
  u.pathname = `/${name}`;
  const url = u.toString();

  const admin = postgres(adminUrl, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  await runMigrations(url);
  // The same `connect` the scripts use: drizzle swaps postgres.js's timestamp serialisers, and a
  // bare client hid a bug that only the real connection showed (a Date parameter failed).
  const handle = connect(url, { max: 6 });
  const sql = handle.sql;

  return {
    url,
    sql,
    reset: async () => {
      await sql`truncate companies, jobs, chunks, crawl_runs restart identity cascade`;
    },
    drop: async () => {
      await handle.close();
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end({ timeout: 5 });
    },
  };
}

/**
 * A fingerprint of every row of the crawl's tables. Two equal snapshots mean not one value changed,
 * timestamps included.
 */
export async function snapshot(sql: Sql): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const table of ["companies", "jobs", "chunks", "crawl_runs"]) {
    const [row] = await sql<{ fp: string | null; n: number }[]>`
      select md5(coalesce(string_agg(t::text, '|' order by t::text), '')) as fp, count(*)::int as n
      from ${sql(table)} t`;
    out[table] = `${row?.n}:${row?.fp}`;
  }
  return out;
}
