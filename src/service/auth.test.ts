// The bearer check on its own. PR 5b. The service tests (server.test.ts) prove it guards the route.

import { describe, expect, it } from "vitest";
import { bearerChecker } from "./auth";
import { testSecret } from "./test-support/http";

describe("bearerChecker", () => {
  const secret = testSecret();
  const check = bearerChecker(secret);

  it("accepts exactly `Bearer <secret>`, scheme in any case", () => {
    expect(check(`Bearer ${secret}`)).toBe(true);
    expect(check(`bearer ${secret}`)).toBe(true);
    expect(check(`BEARER ${secret}`)).toBe(true);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["scheme only", "Bearer"],
    ["scheme and a space", "Bearer "],
    ["no scheme", secret],
    ["another scheme", `Basic ${secret}`],
    ["every prefix of the secret", null],
    ["the secret plus a character", `Bearer ${secret}x`],
    ["a leading space", ` Bearer ${secret}`],
    ["a trailing newline", `Bearer ${secret}\n`],
    ["the secret in another case", `Bearer ${secret.toUpperCase()}`],
  ])("rejects %s", (label, header) => {
    if (header === null) {
      // A comparison that stops at the shorter string (`secret.startsWith(token)`, or `===` against
      // `secret.slice(0, token.length)`) would accept these.
      for (let n = 0; n < secret.length; n++) expect(check(`Bearer ${secret.slice(0, n)}`), `prefix ${n}`).toBe(false);
      return;
    }
    expect(check(header), label).toBe(false);
  });

  it("a different secret's checker rejects this secret", () => {
    expect(bearerChecker(testSecret())(`Bearer ${secret}`)).toBe(false);
  });
});
