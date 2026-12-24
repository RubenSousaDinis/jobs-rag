// The page-load counter in the built app: it counts, and no state of its database slows a page.
// PR 13e, #10. src/proxy.test.ts has the counting rules; this has what only the build can show.
//
// The control is the same page asked for by a crawler, which isn't counted: same server, same
// database, same moment. /match reads the app database itself, so a database that never answers
// slows it with or without the counter, and only the comparison says whose wait it is.

import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../../lib/db/test-support/db";
import { startBuiltApp, type BuiltApp } from "./server";

const PAGES = ["/", "/search", "/match", "/match/example", "/about", "/eval"];
const PERSON = {
  "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  accept: "text/html",
  "sec-fetch-dest": "document",
};
const CRAWLER = { ...PERSON, "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" };
/** Loads of each page, counted and not, in each state of the database. */
const TIMES = 10;

let db: TestDatabase;
let silent: Server;
const sockets = new Set<Socket>();

beforeAll(async () => {
  db = await createTestDatabase("built_loads");
  silent = createServer((s) => void sockets.add(s.on("error", () => {})));
  await new Promise<void>((ready) => silent.listen(0, "127.0.0.1", ready));
});
afterAll(async () => {
  for (const s of sockets) s.destroy();
  silent?.close();
  await db?.drop();
});

/** The corpus stays on the good database: only the counter's side fails. */
const start = (appDatabase: string) => startBuiltApp({ DATABASE_URL: db.url, APP_DATABASE_URL: appDatabase });

async function open(app: BuiltApp, page: string, headers: Record<string, string>) {
  const from = performance.now();
  const res = await fetch(app.base + page, { headers, redirect: "manual" });
  await res.arrayBuffer();
  return { status: res.status, ms: performance.now() - from };
}

const median = (ms: number[]) => [...ms].sort((a, b) => a - b)[Math.floor(ms.length / 2)]!;

/** Every page, counted and not in turn: all 200, and as fast. Prints the times: they are the PR's evidence. */
async function compare(app: BuiltApp, state: string) {
  for (const page of PAGES) {
    await open(app, page, CRAWLER); // The first load of a page also loads its code.
    const counted: number[] = [];
    const control: number[] = [];
    for (let i = 0; i < TIMES; i++) {
      for (const [headers, times] of [[PERSON, counted], [CRAWLER, control]] as const) {
        const { status, ms } = await open(app, page, headers);
        expect(status, page).toBe(200);
        times.push(ms);
      }
    }
    const show = (ms: number[]) => `${median(ms).toFixed(1)} (max ${Math.max(...ms).toFixed(1)})`;
    console.log(`${state} | ${page} | counted ${show(counted)} ms | not counted ${show(control)} ms | ${TIMES} loads each`);
    // The slowest one too: once postgres.js has failed to connect it fails fast for a while, so a page
    // that waited for the counter would stall for 3 s once or twice and leave the median alone.
    expect(median(counted) - median(control), `${page}, median`).toBeLessThan(250);
    expect(Math.max(...counted) - Math.max(...control), `${page}, slowest`).toBeLessThan(1_500);
  }
}

const loads = async () => (await db.sql<{ n: number }[]>`select coalesce(sum(loads), 0)::int as n from page_loads`)[0]!.n;

/** The count is written after the answer, so wait for it: a second is far more than it takes. */
async function settledLoads(expected: number) {
  for (let i = 0; i < 20 && (await loads()) < expected; i++) await new Promise((r) => setTimeout(r, 50));
  return loads();
}

describe("with the table", () => {
  let app: BuiltApp;
  beforeAll(async () => {
    app = await start(db.url);
  });
  afterAll(() => app?.stop());

  it("a load of each page is a row, and what isn't a load is none", async () => {
    for (const page of PAGES) await open(app, page, { ...PERSON, referer: "https://news.example.org/item?id=1" });
    await open(app, "/search?q=nurse", { ...PERSON, referer: `${app.base}/search?q=nurse` });
    // Next's own requests for a page it is already in: Next takes `rsc` off before the proxy runs.
    for (const page of PAGES) await open(app, page, { ...PERSON, rsc: "1", accept: "*/*", "sec-fetch-dest": "empty" });
    await open(app, "/about", { ...PERSON, "sec-purpose": "prefetch" });
    await fetch(`${app.base}/about`, { method: "HEAD", headers: PERSON });
    await open(app, "/manifest.webmanifest", PERSON);
    await open(app, "/about", CRAWLER);
    await settledLoads(7);
    const rows = await db.sql<{ row: string }[]>`select path || ' ' || referrer || ' ' || loads as row from page_loads order by 1`;
    expect(rows.map((r) => r.row).sort()).toEqual([...PAGES.map((p) => `${p} news.example.org 1`), "/search (own) 1"].sort());
  });

  it("is no slower for it", async () => {
    const before = await loads();
    await compare(app, "working");
    expect(await settledLoads(before + PAGES.length * TIMES)).toBe(before + PAGES.length * TIMES);
  });
});

describe("without a working counter, every page still answers 200 at its usual speed", () => {
  it.each([
    ["table missing", () => db.url, "42P01"],
    ["database unreachable", () => "postgres://nobody@127.0.0.1:1/none", "ECONNREFUSED"],
    // It takes the connection and never says a word. Which of the counter's limits ends first is a race.
    ["database silent", () => `postgres://nobody@127.0.0.1:${(silent.address() as AddressInfo).port}/none`, "(CONNECT|QUEUE|QUERY)_TIMEOUT"],
  ])("%s", async (state, url, kind) => {
    if (state === "table missing") await db.sql`drop table page_loads`;
    const app = await start(url());
    try {
      await compare(app, state);
      const lines = () => app.output().split("\n").filter((l) => l.includes("page loads:"));
      for (let i = 0; i < 100 && lines().length === 0; i++) await new Promise((r) => setTimeout(r, 50));
      expect(lines()).toEqual([expect.stringMatching(new RegExp(`^page loads: not counted: ${kind}$`))]);
    } finally {
      app.stop();
    }
  }, 120_000);
});
