// The results page's metadata: never indexed, whatever the layout says later (PR 13 turns indexing
// on for the site), and a title that holds the visitor's query cut at 80 characters. PR 7, review 1.

import { describe, expect, it } from "vitest";
import { generateMetadata } from "./page";

const meta = (params: Record<string, string>) => generateMetadata({ searchParams: Promise.resolve(params) });

describe("generateMetadata", () => {
  it("is noindex, nofollow", async () => {
    expect((await meta({ q: "backend" })).robots).toEqual({ index: false, follow: false });
    expect((await meta({})).robots).toEqual({ index: false, follow: false });
  });

  it("titles the page with the query, trimmed", async () => {
    expect((await meta({ q: "  backend   engineer " })).title).toBe("backend engineer · jobs-rag search");
    expect((await meta({})).title).toBe("Search · jobs-rag");
  });

  it("cuts a long query at 80 characters", async () => {
    const q = "a".repeat(80);
    expect((await meta({ q })).title).toBe(`${q} · jobs-rag search`);
    const title = String((await meta({ q: "b".repeat(200) })).title);
    expect(title).toBe(`${"b".repeat(79)}… · jobs-rag search`);
    expect(title.split(" · ")[0]).toHaveLength(80);
  });
});
