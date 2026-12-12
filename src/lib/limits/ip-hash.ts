// The visitor's IP, turned into a key that can count requests but can't be joined across days.
// PR 8, lesson 09.
//
// Spec §11: "IP address: No. Only a salted HMAC for rate limiting; the salt rotates daily, so hashes
// can't be joined across days."
//
//   salt(day) = HMAC-SHA256(IP_HASH_SECRET, "YYYY-MM-DD")      (UTC date)
//   hash      = HMAC-SHA256(salt(day), network(ip))
//
// The salt is derived, never stored: there is no table of salts to leak, and yesterday's salt can't
// be recomputed without the secret. A plain hash of the IP was rejected: there are only 2^32 IPv4
// addresses, so anyone with the table could reverse every row in minutes.
//
// No fallback secret, in any environment. A constant in the code would be public (the repo goes
// public) and would make every hash reversible. A missing secret is a refusal (`unavailable`), so
// the LLM endpoints fail closed.

import { createHmac } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";

export const IP_HASH_SECRET_ENV = "IP_HASH_SECRET";
/** 32 bytes of hex is what `openssl rand -hex 32` prints; anything shorter is a typo or a placeholder. */
export const MIN_SECRET_LENGTH = 32;

type Env = Readonly<Record<string, string | undefined>>;

export function readIpHashSecret(env: Env): string | null {
  const value = env[IP_HASH_SECRET_ENV]?.trim();
  return value && value.length >= MIN_SECRET_LENGTH ? value : null;
}

export function utcDate(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function hmac(key: string | Buffer, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

/** Expands an IPv6 address to its eight 16-bit groups, or null if it isn't one. */
export function ipv6Groups(ip: string): number[] | null {
  if (!isIPv6(ip)) return null;
  let text = ip.toLowerCase();
  const zone = text.indexOf("%");
  if (zone >= 0) text = text.slice(0, zone);
  // An embedded IPv4 tail (::ffff:1.2.3.4) becomes two groups.
  const v4 = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (v4) {
    const [a, b, c, d] = v4.slice(1).map(Number) as [number, number, number, number];
    text = `${text.slice(0, v4.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head = "", tail] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const missing = 8 - left.length - right.length;
  if (tail === undefined && missing !== 0) return null;
  return [...left, ...Array<string>(Math.max(0, missing)).fill("0"), ...right].map((g) => parseInt(g, 16));
}

/**
 * The part of an address that identifies one visitor. IPv4: the whole address. IPv6: the /64
 * network, because one home or one cloud VM is usually given a whole /64 and can pick any of its
 * 2^64 addresses; counting per address would give one client unlimited requests. An IPv4-mapped
 * IPv6 address (::ffff:1.2.3.4) counts as the IPv4 address it carries.
 * Returns null for something that isn't an IP: the caller must not hash garbage into a fresh key.
 */
export function networkOf(ip: string): string | null {
  const text = ip.trim();
  if (isIPv4(text)) return text;
  const groups = ipv6Groups(text);
  if (!groups) return null;
  const isMapped = groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff;
  if (isMapped) {
    const [hi = 0, lo = 0] = groups.slice(6);
    return `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
  }
  return `${groups
    .slice(0, 4)
    .map((g) => g.toString(16))
    .join(":")}::/64`;
}

/** The daily-rotating key for one visitor, as 64 hex characters. Null if `ip` isn't an IP. */
export function hashIp(ip: string, secret: string, nowMs: number): string | null {
  const network = networkOf(ip);
  if (network === null) return null;
  const salt = hmac(secret, utcDate(nowMs));
  return hmac(salt, network).toString("hex");
}
