import { describe, expect, it } from "vitest";
import { hashIp, ipv6Groups, networkOf, readIpHashSecret } from "./ip-hash";

// A made-up test value, not a secret: tests never read the environment.
const SECRET = "test-only-secret-0123456789abcdef0123456789";
const DAY1 = Date.UTC(2026, 11, 12, 9);
const DAY1_LATE = Date.UTC(2026, 11, 12, 23, 59, 59);
const DAY2 = Date.UTC(2026, 11, 13, 0, 0, 1);

describe("networkOf", () => {
  it.each([
    ["IPv4", "203.0.113.7", "203.0.113.7"],
    ["IPv4 with spaces", " 203.0.113.7 ", "203.0.113.7"],
    ["IPv6 full", "2001:0db8:85a3:0000:0000:8a2e:0370:7334", "2001:db8:85a3:0::/64"],
    ["IPv6 compressed", "2001:db8:85a3::8a2e:370:7334", "2001:db8:85a3:0::/64"],
    ["IPv6 upper case", "2001:DB8:85A3::1", "2001:db8:85a3:0::/64"],
    ["IPv6 with zone", "fe80::1%eth0", "fe80:0:0:0::/64"],
    ["IPv6 loopback", "::1", "0:0:0:0::/64"],
    ["IPv4-mapped IPv6", "::ffff:203.0.113.7", "203.0.113.7"],
    ["IPv4-mapped IPv6, hex form", "::ffff:cb00:7107", "203.0.113.7"],
    ["not an IP", "hello", null],
    ["empty", "", null],
    ["a list (raw x-forwarded-for)", "203.0.113.7, 10.0.0.1", null], // public-hygiene: allow (synthetic private IP)
  ])("%s", (_name, ip, expected) => {
    expect(networkOf(ip)).toBe(expected);
  });
});

describe("ipv6Groups", () => {
  it("expands :: in the middle, start and end", () => {
    expect(ipv6Groups("1::2")).toEqual([1, 0, 0, 0, 0, 0, 0, 2]);
    expect(ipv6Groups("::2")).toEqual([0, 0, 0, 0, 0, 0, 0, 2]);
    expect(ipv6Groups("1::")).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
    expect(ipv6Groups("1.2.3.4")).toBeNull();
  });
});

describe("hashIp", () => {
  it("is stable within a UTC day", () => {
    expect(hashIp("203.0.113.7", SECRET, DAY1)).toBe(hashIp("203.0.113.7", SECRET, DAY1_LATE));
  });

  it("changes at UTC midnight, so hashes can't be joined across days", () => {
    expect(hashIp("203.0.113.7", SECRET, DAY1)).not.toBe(hashIp("203.0.113.7", SECRET, DAY2));
  });

  it("differs per IP and per secret", () => {
    expect(hashIp("203.0.113.7", SECRET, DAY1)).not.toBe(hashIp("203.0.113.8", SECRET, DAY1));
    expect(hashIp("203.0.113.7", SECRET, DAY1)).not.toBe(hashIp("203.0.113.7", `${SECRET}x`, DAY1));
  });

  it("puts every address of one IPv6 /64 in one bucket", () => {
    expect(hashIp("2001:db8:1:2::1", SECRET, DAY1)).toBe(hashIp("2001:db8:1:2:ffff:ffff:ffff:ffff", SECRET, DAY1));
    expect(hashIp("2001:db8:1:2::1", SECRET, DAY1)).not.toBe(hashIp("2001:db8:1:3::1", SECRET, DAY1));
  });

  it("never contains the IP and is 64 hex characters", () => {
    const h = hashIp("203.0.113.7", SECRET, DAY1)!;
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain("203");
  });

  it("returns null for something that isn't an IP", () => {
    expect(hashIp("nope", SECRET, DAY1)).toBeNull();
  });
});

describe("readIpHashSecret", () => {
  it.each([
    ["missing", {}, null],
    ["empty", { IP_HASH_SECRET: "" }, null],
    ["whitespace", { IP_HASH_SECRET: "   " }, null],
    ["too short", { IP_HASH_SECRET: "short" }, null],
    ["missing in production: no fallback", { NODE_ENV: "production" }, null],
    ["missing in development: no fallback either", { NODE_ENV: "development" }, null],
    ["long enough", { IP_HASH_SECRET: SECRET }, SECRET],
  ])("%s", (_name, env, expected) => {
    expect(readIpHashSecret(env)).toBe(expected);
  });
});
