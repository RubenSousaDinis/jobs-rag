// Where the database is. PR 1 (scaffold).
//
// A fresh clone has no `.env`, so local development falls back to the Docker Postgres from
// `docker-compose.yml`. Host port 55432, not 5432: the default port is often taken by a Postgres
// installed on the machine, and colliding with it gives confusing "role does not exist" errors.

/** The Docker Postgres of `docker-compose.yml`. Local-only credentials, not a secret. */
export const LOCAL_DATABASE_URL = "postgres://jobsrag:jobsrag@localhost:55432/jobsrag";

type Env = Readonly<Record<string, string | undefined>>;

/**
 * A database URL missing where one is required: a deployment mistake. Its own name because the app
 * logs an error's kind and never its message (search/error-kind.ts), and "Error" told an operator
 * nothing (PR 1b review). Typically: SEARCH_SERVICE_URL unset in production, so the search fell
 * back to in-process and looked for the corpus database.
 */
export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

/**
 * `DATABASE_URL` when set, else the local Docker database. In production a missing URL is a
 * deployment mistake, so it throws instead of quietly trying localhost.
 */
export function resolveDatabaseUrl(env: Env): string {
  const url = env.DATABASE_URL?.trim();
  if (url) return url;
  if (env.NODE_ENV === "production") {
    throw new DatabaseConfigError("DATABASE_URL is not set (required when NODE_ENV=production)");
  }
  return LOCAL_DATABASE_URL;
}

/**
 * The app database: where the app side keeps what it writes (`rate_limits`, `llm_usage`, the parse
 * cache in `query_cache.parsed`). PR 1b; spec §14. `APP_DATABASE_URL` when set, else `DATABASE_URL`:
 * locally, in CI and in a one-box deploy they are the same database.
 *
 * On Vercel only `APP_DATABASE_URL` is set: the app never holds the corpus database's URL. If
 * neither is set in production it throws, naming both, rather than reaching for localhost.
 */
export function resolveAppDatabaseUrl(env: Env): string {
  const url = env.APP_DATABASE_URL?.trim();
  if (url) return url;
  if (!env.DATABASE_URL?.trim() && env.NODE_ENV === "production") {
    throw new DatabaseConfigError("APP_DATABASE_URL is not set, and neither is DATABASE_URL (one is required when NODE_ENV=production)");
  }
  return resolveDatabaseUrl(env);
}

/**
 * Which database `pnpm db:migrate` migrates. PR 1b. Both get the same migrations (spec §14), so the
 * only question is the URL: `--app` takes the app side's (resolveAppDatabaseUrl), no flag the
 * corpus side's (resolveDatabaseUrl), exactly as before. Any other argument is refused, so a typo
 * never migrates the wrong database.
 */
export function migrationTarget(args: readonly string[], env: Env): { database: "app" | "corpus"; url: string } {
  const unknown = args.filter((a) => a !== "--app");
  if (unknown.length > 0) throw new Error(`unknown argument ${JSON.stringify(unknown[0])}; the only one is --app`);
  return args.includes("--app") ? { database: "app", url: resolveAppDatabaseUrl(env) } : { database: "corpus", url: resolveDatabaseUrl(env) };
}
