// A `fetch` that answers board requests from files, so the crawl runs with no network. PR 3;
// lesson 01; spec §20.3 (level 0).
//
// `<dir>/<slug>.json` is the board's response body. The ETag is a hash of the file, so an
// unchanged file answers `304` exactly like Ashby does, and an edited one answers `200`. A missing
// file is a `404`. The crawl and `fetchBoard` don't know the difference: same code path.

import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

/** The board slug from an Ashby board URL (`.../job-board/<slug>?...`), or null. */
export function slugFromBoardUrl(url: string): string | null {
  try {
    const match = new URL(url).pathname.match(/\/job-board\/([^/]+)$/);
    return match?.[1] ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

export function fileEtag(body: string): string {
  return `"${createHash("sha256").update(body).digest("hex").slice(0, 32)}"`;
}

export function createFileFetch(dir: string): typeof globalThis.fetch {
  return async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const slug = slugFromBoardUrl(url);
    // A slug with a path separator could read outside `dir`.
    if (!slug || slug.includes("/") || slug.includes("\\") || slug.startsWith(".")) {
      return new Response("Not Found", { status: 404 });
    }
    let body: string;
    try {
      body = await readFile(path.join(dir, `${slug}.json`), "utf8");
    } catch {
      return new Response("Not Found", { status: 404 });
    }
    const etag = fileEtag(body);
    const sent = new Headers(init?.headers).get("if-none-match");
    if (sent === etag) return new Response(null, { status: 304, headers: { etag } });
    return new Response(body, { status: 200, headers: { etag, "content-type": "application/json" } });
  };
}

/** The slugs a fixture directory holds: one per `<slug>.json`, sorted. */
export async function fixtureSlugs(dir: string): Promise<string[]> {
  const files = await readdir(dir);
  return files
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -".json".length))
    .sort();
}
