// Where the database is. PR 1 (scaffold).
//
// A fresh clone has no `.env`, so local development falls back to the Docker Postgres from
// `docker-compose.yml`. Host port 55432, not 5432: the default port is often taken by a Postgres
// installed on the machine, and colliding with it gives confusing "role does not exist" errors.

/** The Docker Postgres of `docker-compose.yml`. Local-only credentials, not a secret. */
export const LOCAL_DATABASE_URL = "postgres://jobsrag:jobsrag@localhost:55432/jobsrag";

type Env = Readonly<Record<string, string | undefined>>;

/**
 * `DATABASE_URL` when set, else the local Docker database. In production a missing URL is a
 * deployment mistake, so it throws instead of quietly trying localhost.
 */
export function resolveDatabaseUrl(env: Env): string {
  const url = env.DATABASE_URL?.trim();
  if (url) return url;
  if (env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is not set (required when NODE_ENV=production)");
  }
  return LOCAL_DATABASE_URL;
}
