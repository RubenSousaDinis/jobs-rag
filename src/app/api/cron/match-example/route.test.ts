// The cron route's wiring. PR 10l. The handler's behaviour is tested in lib/match/example/daily.test.ts.

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MATCH_WORST_CASE_MS } from "@/lib/llm/match/match";
import { REMOTE_TIMEOUT_MS } from "@/lib/llm/match/constants";
import { GET, maxDuration, runtime } from "./route";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("segment config", () => {
  it("maxDuration covers a worst-case match, the corpus read and the store, and stays within Hobby's 300 s", () => {
    expect(maxDuration * 1_000).toBeGreaterThanOrEqual(MATCH_WORST_CASE_MS + REMOTE_TIMEOUT_MS + 5_000);
    expect(maxDuration).toBeLessThanOrEqual(300);
    expect(runtime).toBe("nodejs");
  });

  it("is a number literal in the source: Next reads it at build time without running the file", () => {
    expect(readFileSync(path.resolve(__dirname, "route.ts"), "utf8")).toMatch(/^export const maxDuration = \d+;$/m);
  });

  it("vercel.json calls it twice a day, each entry once a day (Hobby), the retry hours after the first", () => {
    // Vercel Cron doesn't retry a failed call: the second entry is the retry, free on a good day
    // because the handler answers "exists" before spending anything.
    const vercel = JSON.parse(readFileSync(path.resolve(process.cwd(), "vercel.json"), "utf8")) as { crons?: { path: string; schedule: string }[] };
    const daily = /^(\d{1,2}) (\d{1,2}) \* \* \*$/;
    expect(vercel.crons?.map((c) => c.path)).toEqual(["/api/cron/match-example", "/api/cron/match-example"]);
    const hours = vercel.crons!.map((c) => Number(daily.exec(c.schedule)?.[2]));
    expect(hours.every((h) => h >= 0 && h < 24)).toBe(true);
    // Hobby fires anywhere in the scheduled hour, so a gap of 2+ hours keeps the two from overlapping.
    expect(hours[1]! - hours[0]!).toBeGreaterThanOrEqual(2);
  });
});

describe("the wired route", () => {
  it("without CRON_SECRET refuses before touching the database or the model", async () => {
    vi.stubEnv("CRON_SECRET", "");
    vi.stubEnv("APP_DATABASE_URL", "postgres://nobody:nothing@127.0.0.1:1/none");
    const res = await GET(new Request("http://localhost/api/cron/match-example", { headers: { authorization: "Bearer " } }));
    expect(res.status).toBe(503);
  });

  it("a wrong secret is a 401", async () => {
    vi.stubEnv("CRON_SECRET", "a-real-looking-secret-0123456789");
    const res = await GET(new Request("http://localhost/api/cron/match-example", { headers: { authorization: "Bearer guess" } }));
    expect(res.status).toBe(401);
  });
});
