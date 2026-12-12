// How search() fails: typed input errors (400 in the service) versus database errors (503), and no
// promise left to reject unobserved. PR 5, review round 1. Needs no running database: the "dead"
// one is a port nothing listens on.

import postgres from "postgres";
import { ZodError } from "zod";
import { afterAll, describe, expect, it } from "vitest";
import { parseSearchRequest, SearchInputError } from "./filters";
import { search } from "./search";

const dead = postgres("postgres://x:y@127.0.0.1:1/none", { connect_timeout: 2, max: 4, onnotice: () => {} });
afterAll(async () => {
  await dead.end({ timeout: 1 });
});

describe("a dead database", () => {
  it("rejects search() with a non-input error, and leaves no unhandled rejection behind", async () => {
    const unhandled: unknown[] = [];
    const listener = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", listener);
    try {
      const err = await search({ sql: dead }, { query: "engineer", mode: "text" }).then(
        () => null,
        (e: unknown) => e,
      );
      expect(err).toBeInstanceOf(Error);
      expect(err).not.toBeInstanceOf(SearchInputError);
      // The terms query and the count query are in flight together; both fail. Give the second one
      // time to settle, and to surface as unhandled if nothing observed it.
      await new Promise((r) => setTimeout(r, 300));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", listener);
    }
  });

  it("hybrid with an embedder still rejects once, with nothing unhandled", async () => {
    const unhandled: unknown[] = [];
    const listener = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", listener);
    try {
      const embedder = async () => ({ embedding: Array.from({ length: 512 }, () => 0.01), tokens: 1 });
      await expect(search({ sql: dead, embedder }, { query: "engineer", filters: { workplace: ["remote"] } })).rejects.toThrow();
      await new Promise((r) => setTimeout(r, 300));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", listener);
    }
  });
});

describe("input errors are one type, SearchInputError", () => {
  it.each([
    ["a wrong shape", { query: 42 }],
    ["a missing query", {}],
    ["an unknown mode", { query: "x", mode: "rerank" }],
    ["a query of spaces", { query: "   \t\n " }],
    ["a query of control characters", { query: "\u0000\u0007\u001b\u007f\u0085" }],
  ])("%s", (_label, input) => {
    expect(() => parseSearchRequest(input)).toThrow(SearchInputError);
  });

  it("wraps the ZodError and lists the issues", () => {
    try {
      parseSearchRequest({ query: "x", filters: { salaryMinEur: "lots" } });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(SearchInputError);
      expect((e as SearchInputError).cause).toBeInstanceOf(ZodError);
      expect((e as SearchInputError).issues[0]!.path).toEqual(["filters", "salaryMinEur"]);
    }
  });

  it("search() throws it before touching the database", async () => {
    // The dead database would raise a connection error if it were reached.
    await expect(search({ sql: dead }, { query: "\u0000" })).rejects.toBeInstanceOf(SearchInputError);
    await expect(search({ sql: dead }, { query: "" })).rejects.toBeInstanceOf(SearchInputError);
  });
});

describe("control characters", () => {
  it("become spaces in the query, which is then whitespace-collapsed", () => {
    expect(parseSearchRequest({ query: "rust\u0000jobs\u0007 in\u001b\tLisbon\u0085" }).request.query).toBe("rust jobs in Lisbon");
  });

  it("make a filter value fail its closed list or slug check, so it is dropped", () => {
    const { request, dropped } = parseSearchRequest({
      query: "x",
      filters: { workplace: ["remote\u0000"], countries: ["P\u0000T"], regions: ["EU\u0007"], companies: ["acme\u0000", "acme"] },
    });
    expect(request.filters).toMatchObject({ workplace: [], countries: [], regions: [], companies: ["acme"] });
    expect(dropped).toHaveLength(4);
  });
});
