// The search service's bearer check. PR 5b; spec §14.
//
// Both sides are hashed with SHA-256 and the two 32-byte digests compared with `timingSafeEqual`.
// Comparing the strings directly (`===`) returns at the first differing character, so response time
// tells an attacker how many leading characters were right. `timingSafeEqual` on the raw strings
// would throw on a length mismatch, which leaks the length instead. Equal-length digests leak
// neither: the time no longer depends on the token's length or content.

import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();

// RFC 7235: the scheme is case-insensitive. Exactly one space, then a token with no spaces.
const BEARER = /^Bearer ([^\s]+)$/i;

/** A checker for one secret: true only for `Authorization: Bearer <secret>`. */
export function bearerChecker(secret: string): (authorization: string | undefined) => boolean {
  const expected = digest(secret);
  return (authorization) => {
    const match = authorization === undefined ? null : BEARER.exec(authorization);
    // A missing or malformed header is still hashed and compared, against a token that can't
    // match, so it takes the same path as a wrong one.
    const actual = digest(match?.[1] ?? "");
    return timingSafeEqual(actual, expected) && match !== null;
  };
}
