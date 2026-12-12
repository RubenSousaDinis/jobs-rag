// Shows fetchBoard's three outcomes against the live API: 200, 304 with the ETag, 404. PR 2a;
// lesson 01.
//
//   pnpm tsx scripts/live-check.ts <slug>
//
// Three requests, ≥ 1 s apart. The fetch passed in is built on node:https instead of the global
// fetch, because the global fetch decompresses gzip silently and can't report the bytes that
// actually crossed the wire. The 200 body is saved to fixtures/real/ (git-ignored).

import { request } from "node:https";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { fetchBoard, systemClock, type FetchBoardResult } from "../src/lib/ashby/client";

const GAP_MS = 1_000;
const UNKNOWN_SLUG = "jobs-rag-no-such-board";

interface WireLog {
  sent: Record<string, string>;
  status: number;
  encoding: string | undefined;
  wireBytes: number;
  decodedBytes: number;
  body: Buffer;
}

/** A minimal fetch over node:https that records request headers and raw vs decoded size. */
function measuringFetch(log: WireLog[]): typeof fetch {
  return (input, init) =>
    new Promise<Response>((resolve, reject) => {
      const sent: Record<string, string> = {};
      new Headers(init?.headers).forEach((value, key) => (sent[key] = value));
      const req = request(new URL(String(input)), { method: "GET", headers: sent }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("error", reject);
        res.on("end", () => {
          const wire = Buffer.concat(chunks);
          const encoding = res.headers["content-encoding"];
          const body = encoding === "gzip" ? gunzipSync(wire) : wire;
          const status = res.statusCode ?? 0;
          log.push({ sent, status, encoding, wireBytes: wire.length, decodedBytes: body.length, body });
          const headers = new Headers();
          for (const [key, value] of Object.entries(res.headers)) {
            if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(", ") : value);
          }
          const nullBody = status === 204 || status === 304;
          resolve(new Response(nullBody ? null : new Uint8Array(body), { status, headers }));
        });
      });
      req.on("error", reject);
      init?.signal?.addEventListener("abort", () => req.destroy(new Error("aborted")));
      req.end();
    });
}

function line(label: string, result: FetchBoardResult, wire: WireLog | undefined): string {
  return [
    `${label}: status=${result.status}`,
    `http=${result.httpStatus}`,
    `jobs=${result.jobs.length}`,
    `dropped=${result.dropped.length}`,
    `wire=${wire?.wireBytes ?? "?"}B`,
    `decoded=${wire?.decodedBytes ?? "?"}B`,
    `encoding=${wire?.encoding ?? "none"}`,
    `ms=${result.ms}`,
    `etag=${result.etag ?? "null"}`,
  ].join(" ");
}

async function main(): Promise<void> {
  const slug = process.argv[2];
  if (!slug) throw new Error("usage: live-check.ts <slug>");
  const log: WireLog[] = [];
  const deps = { fetch: measuringFetch(log), clock: systemClock };

  const first = await fetchBoard(slug, null, deps);
  const firstWire = log.at(-1);
  console.log(`request headers: ${JSON.stringify(firstWire?.sent)}`);
  console.log(line(`GET ${slug}`, first, firstWire));
  if (first.status === "ok" && firstWire) {
    await writeFile(path.join(process.cwd(), "fixtures", "real", `${slug}.json`), firstWire.body);
  }

  await systemClock.sleep(GAP_MS);
  const second = await fetchBoard(slug, first.etag, deps);
  console.log(line(`GET ${slug} If-None-Match`, second, log.at(-1)));

  await systemClock.sleep(GAP_MS);
  const unknown = await fetchBoard(UNKNOWN_SLUG, null, deps);
  console.log(line(`GET ${UNKNOWN_SLUG}`, unknown, log.at(-1)));
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
