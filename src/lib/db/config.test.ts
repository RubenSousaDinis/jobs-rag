import { describe, expect, it } from "vitest";
import { DatabaseConfigError, LOCAL_DATABASE_URL, migrationTarget, resolveAppDatabaseUrl, resolveDatabaseUrl } from "./config";

describe("resolveDatabaseUrl", () => {
  const cases: Array<{ name: string; env: Record<string, string | undefined>; want: string }> = [
    { name: "uses DATABASE_URL when set", env: { DATABASE_URL: "postgres://u@h/db" }, want: "postgres://u@h/db" },
    { name: "trims whitespace", env: { DATABASE_URL: "  postgres://u@h/db\n" }, want: "postgres://u@h/db" },
    { name: "falls back to Docker when unset", env: {}, want: LOCAL_DATABASE_URL },
    { name: "falls back to Docker when empty", env: { DATABASE_URL: "" }, want: LOCAL_DATABASE_URL },
    { name: "falls back in test", env: { NODE_ENV: "test" }, want: LOCAL_DATABASE_URL },
    {
      name: "production with a URL uses it",
      env: { NODE_ENV: "production", DATABASE_URL: "postgres://prod" },
      want: "postgres://prod",
    },
  ];

  it.each(cases)("$name", ({ env, want }) => {
    expect(resolveDatabaseUrl(env)).toBe(want);
  });

  it("throws in production when DATABASE_URL is missing", () => {
    expect(() => resolveDatabaseUrl({ NODE_ENV: "production" })).toThrow(/DATABASE_URL/);
  });

  it("the local default points at the compose port, not 5432", () => {
    expect(new URL(LOCAL_DATABASE_URL).port).toBe("55432");
  });
});

describe("resolveAppDatabaseUrl (PR 1b)", () => {
  const APP = "postgres://app@managed/app";
  const CORPUS = "postgres://corpus@self-hosted/corpus";
  const cases: Array<{ name: string; env: Record<string, string | undefined>; want: string }> = [
    { name: "APP_DATABASE_URL set: it wins over DATABASE_URL", env: { APP_DATABASE_URL: APP, DATABASE_URL: CORPUS }, want: APP },
    { name: "APP_DATABASE_URL set, DATABASE_URL unset (Vercel)", env: { APP_DATABASE_URL: APP, NODE_ENV: "production" }, want: APP },
    { name: "APP_DATABASE_URL unset: falls back to DATABASE_URL", env: { DATABASE_URL: CORPUS }, want: CORPUS },
    { name: "APP_DATABASE_URL empty: falls back to DATABASE_URL", env: { APP_DATABASE_URL: "  ", DATABASE_URL: CORPUS }, want: CORPUS },
    { name: "both the same (one-box deploy)", env: { APP_DATABASE_URL: CORPUS, DATABASE_URL: CORPUS }, want: CORPUS },
    { name: "trims APP_DATABASE_URL", env: { APP_DATABASE_URL: ` ${APP}\n` }, want: APP },
    { name: "neither set outside production: the local Docker database", env: {}, want: LOCAL_DATABASE_URL },
    { name: "production, only DATABASE_URL: falls back to it", env: { NODE_ENV: "production", DATABASE_URL: CORPUS }, want: CORPUS },
  ];

  it.each(cases)("$name", ({ env, want }) => {
    expect(resolveAppDatabaseUrl(env)).toBe(want);
  });

  it("production with neither set throws and names both, instead of trying localhost", () => {
    expect(() => resolveAppDatabaseUrl({ NODE_ENV: "production" })).toThrow(/APP_DATABASE_URL.*DATABASE_URL/);
    expect(() => resolveAppDatabaseUrl({ NODE_ENV: "production", APP_DATABASE_URL: " " })).toThrow(/APP_DATABASE_URL/);
  });

  it("both throws carry the name a log line shows (the kind, never the message)", () => {
    expect(() => resolveAppDatabaseUrl({ NODE_ENV: "production" })).toThrow(DatabaseConfigError);
    expect(() => resolveDatabaseUrl({ NODE_ENV: "production" })).toThrow(expect.objectContaining({ name: "DatabaseConfigError" }));
  });
});

describe("migrationTarget (PR 1b)", () => {
  const env = { APP_DATABASE_URL: "postgres://app/a", DATABASE_URL: "postgres://corpus/c" };

  it("no argument: DATABASE_URL, as before", () => {
    expect(migrationTarget([], env)).toEqual({ database: "corpus", url: "postgres://corpus/c" });
  });

  it("--app: APP_DATABASE_URL", () => {
    expect(migrationTarget(["--app"], env)).toEqual({ database: "app", url: "postgres://app/a" });
  });

  it("--app without APP_DATABASE_URL: DATABASE_URL (one-box)", () => {
    expect(migrationTarget(["--app"], { DATABASE_URL: "postgres://corpus/c" })).toEqual({ database: "app", url: "postgres://corpus/c" });
  });

  it("refuses any other argument", () => {
    expect(() => migrationTarget(["--ap"], env)).toThrow(/--ap/);
  });
});
