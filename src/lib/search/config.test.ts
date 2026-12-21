// Start-up checks of the search service settings. PR 5b.

import { describe, expect, it } from "vitest";
import { parseSearchServiceUrl, requireSearchServiceSecret, SearchConfigError } from "./config";

describe("requireSearchServiceSecret", () => {
  it("needs 32+ characters after trimming", () => {
    expect(requireSearchServiceSecret({ SEARCH_SERVICE_SECRET: ` ${"a".repeat(32)}\n` })).toBe("a".repeat(32));
    expect(() => requireSearchServiceSecret({})).toThrow(SearchConfigError);
    expect(() => requireSearchServiceSecret({ SEARCH_SERVICE_SECRET: "   " })).toThrow(/not set/);
    expect(() => requireSearchServiceSecret({ SEARCH_SERVICE_SECRET: "a".repeat(31) })).toThrow(/shorter than 32/);
  });

  it("never puts the value in the message", () => {
    const value = "MARKER-short";
    try {
      requireSearchServiceSecret({ SEARCH_SERVICE_SECRET: value });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).not.toContain(value);
    }
  });
});

describe("parseSearchServiceUrl", () => {
  const url = (v: string | undefined) => parseSearchServiceUrl({ SEARCH_SERVICE_URL: v });

  it("unset or empty → null (in-process search)", () => {
    expect(url(undefined)).toBeNull();
    expect(url("  ")).toBeNull();
  });

  it("https, with or without a path prefix → the /v1/search endpoint under it", () => {
    expect(url("https://search.example.test")?.href).toBe("https://search.example.test/v1/search");
    expect(url("https://search.example.test/")?.href).toBe("https://search.example.test/v1/search");
    expect(url("https://example.test/prefix")?.href).toBe("https://example.test/prefix/v1/search");
  });

  it("plain http only to loopback", () => {
    expect(url("http://localhost:8080")?.href).toBe("http://localhost:8080/v1/search");
    expect(url("http://127.0.0.1:8080")?.href).toBe("http://127.0.0.1:8080/v1/search");
    expect(url("http://[::1]:8080")?.href).toBe("http://[::1]:8080/v1/search");
  });

  it.each([
    ["plain http elsewhere", "http://search.example.test"],
    ["http to a private address", "http://10.0.0.2:8080"], // public-hygiene: allow (synthetic private IP)
    ["http to a look-alike", "http://localhost.example.test"],
    ["another scheme", "ftp://search.example.test"],
    ["not a URL", "search.example.test"],
    ["credentials", "https://user:pass@search.example.test"],
    ["a query", "https://search.example.test/?token=x"],
    ["a fragment", "https://search.example.test/#x"],
  ])("refuses %s", (_label, value) => {
    expect(() => url(value)).toThrow(SearchConfigError);
  });
});
