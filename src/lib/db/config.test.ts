import { describe, expect, it } from "vitest";
import { LOCAL_DATABASE_URL, resolveDatabaseUrl } from "./config";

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
