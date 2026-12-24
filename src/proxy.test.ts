// The page-load counter where the site meets it: a request into src/proxy.ts, rows out of a real
// Postgres. PR 13e, #10. The pool is the counter's own, opened from APP_DATABASE_URL as on Vercel.

import { connect as dial, createServer, type AddressInfo } from "node:net";
import { NextRequest, type NextFetchEvent } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { connect } from "./lib/db/client";
import { createTestDatabase, type TestDatabase } from "./lib/db/test-support/db";
import { utcDayOf } from "./lib/utc-day";
import { COUNTED_PATHS } from "./lib/page-loads/countable";
import { addPageLoad } from "./lib/page-loads/store";
import { config, proxy } from "./proxy";

const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const PAGES = ["/", "/search", "/match", "/match/example", "/about", "/eval"];

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase("page_loads", { max: 20 });
  vi.stubEnv("PAGE_LOADS", "on");
  vi.stubEnv("APP_DATABASE_URL", db.url);
  // A wrong choice of database must fail here, not count somewhere else.
  vi.stubEnv("DATABASE_URL", "postgres://nobody@127.0.0.1:1/none");
});
beforeEach(() => db.sql`truncate page_loads`);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.drop();
});

type Load = { method?: string; headers?: Record<string, string | null> };

/** What Chrome sends for a typed address; null removes a header. */
function request(path: string, { method = "GET", headers = {} }: Load = {}) {
  const all = { host: "jobs-rag.example", "user-agent": CHROME, accept: "text/html,*/*;q=0.8", "sec-fetch-dest": "document", ...headers };
  const sent = Object.entries(all).filter((h): h is [string, string] => h[1] !== null);
  return new NextRequest(`https://jobs-rag.example${path}`, { method, headers: sent });
}

/** Runs the proxy and waits for what it left running, which the visitor never does. */
async function load(path: string, init?: Load) {
  const waiting: Promise<unknown>[] = [];
  const answer = proxy(request(path, init), { waitUntil: (p: Promise<unknown>) => waiting.push(p) } as unknown as NextFetchEvent);
  expect(answer).toBeUndefined();
  await Promise.all(waiting);
}

/** "path referrer loads" per row, in the same order whatever the database's locale. */
const rows = async () =>
  (await db.sql<{ row: string }[]>`select path || ' ' || referrer || ' ' || loads as row from page_loads order by path collate "C", referrer collate "C"`).map((r) => r.row);

const referrerOf = async (referer: string | null, headers: Record<string, string> = {}) => {
  await db.sql`truncate page_loads`;
  await load("/about", { headers: { referer, ...headers } });
  return (await db.sql<{ referrer: string }[]>`select referrer from page_loads`).map((r) => r.referrer);
};

describe("what a load leaves", () => {
  it("one row for each page, counted up by the next load", async () => {
    for (const page of PAGES) await load(page);
    await load("/about");
    expect(await rows()).toEqual(["/ (none) 1", "/about (none) 2", "/eval (none) 1", "/match (none) 1", "/match/example (none) 1", "/search (none) 1"]);
  });

  it("the matcher, the rules and the six pages are the same list", () => {
    expect(config.matcher).toEqual(COUNTED_PATHS);
    expect(COUNTED_PATHS).toEqual(PAGES);
  });

  it("nothing of a search's query, in any column", async () => {
    await load("/search?q=nurse+in+Porto", { headers: { referer: "https://jobs-rag.example/search?q=nurse" } });
    const all = await db.sql`select * from page_loads`;
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ path: "/search", referrer: "(own)", loads: 1 });
    expect(Object.keys(all[0]!).sort()).toEqual(["day", "loads", "path", "referrer"]);
    expect(JSON.stringify(all)).not.toMatch(/nurse|Porto/);
  });

  it("a new row when the UTC day changes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-15T23:59:59Z"));
    await load("/");
    vi.setSystemTime(new Date("2027-01-16T00:00:01Z"));
    await load("/");
    const days = await db.sql`select day::text, loads from page_loads order by day`;
    expect([...days]).toEqual([
      { day: "2027-01-15", loads: 1 },
      { day: "2027-01-16", loads: 1 },
    ]);
  });

  it("every one of 100 loads at once", async () => {
    await Promise.all(Array.from({ length: 100 }, () => load("/", { headers: { referer: "https://news.example.org/" } })));
    expect(await rows()).toEqual(["/ news.example.org 100"]);
  });
});

describe("the referrer", () => {
  it.each([
    ["none sent", null, "(none)"],
    ["a path, a query, a port and credentials", "https://user:secret@example.com:8443/feed/?q=private#x", "example.com"],
    ["capitals", "https://WWW.LinkedIn.com/", "www.linkedin.com"],
    ["a name ending in a dot", "https://news.example.org./", "news.example.org"],
    ["our own host", "https://jobs-rag.example/match", "(own)"],
    ["not a URL", "not a url", "(unreadable)"],
    ["an Android app", "android-app://com.linkedin.android/", "com.linkedin.android"],
    ["an Android app's package in capitals, with a path", "android-app://com.Example.Mail/https/x?q=private", "com.example.mail"],
    ["an Android app spelled like a marker", "android-app://(own)/", "(unreadable)"],
    ["an Android app named like us", "android-app://jobs-rag.example/", "jobs-rag.example"],
    ["another scheme", "ftp://files.example.org/", "(unreadable)"],
    ["a host spelled like a marker", "http://(own)/", "(unreadable)"],
    ["an IPv4 address", "http://203.0.113.7/", "(unreadable)"],
    ["an IPv6 address", "http://[2001:db8::1]/", "(unreadable)"],
    ["a name with no dot", "http://intranet/wiki", "(unreadable)"],
    ["254 characters", `https://${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(60)}.${"e".repeat(6)}.org/`, "(unreadable)"],
  ])("%s", async (_what, referer, stored) => {
    expect(await referrerOf(referer)).toEqual([stored]);
  });

  it("own host is the one asked for, so a preview address works, port or not", async () => {
    expect(await referrerOf("http://localhost:3000/about", { host: "localhost:3000" })).toEqual(["(own)"]);
    expect(await referrerOf("https://jobs-rag.example/", { host: "preview.example" })).toEqual(["jobs-rag.example"]);
  });
});

describe("the cap on outside hosts", () => {
  const today = () => utcDayOf(new Date());
  const seed = (n: number) => db.sql`insert into page_loads select ${today()}::date, '/', 'h' || i || '.example', 1 from generate_series(1, ${n}::int) i`;
  const outside = async () =>
    (await db.sql<{ n: number }[]>`select count(distinct referrer)::int as n from page_loads where referrer not like '(%'`)[0]!.n;

  it("the 200th is kept, the 201st goes to (other), known hosts and markers still count", async () => {
    await seed(199);
    await load("/", { headers: { referer: "https://last.example/" } });
    await load("/", { headers: { referer: "https://late.example/" } });
    await load("/about", { headers: { referer: "https://h7.example/" } });
    await load("/about");
    expect(await outside()).toBe(200);
    expect(await rows()).toEqual(expect.arrayContaining(["/ last.example 1", "/ (other) 1", "/about h7.example 1", "/about (none) 1"]));
  });

  it("yesterday's hosts don't use up today's", async () => {
    await db.sql`insert into page_loads select ${today()}::date - 1, '/', 'h' || i || '.example', 1 from generate_series(1, 200) i`;
    await load("/", { headers: { referer: "https://new.example/" } });
    expect(await rows()).toContain("/ new.example 1");
  });

  it("20 connections at once pass it by 19 at most, and lose no load", async () => {
    await seed(195);
    const many = connect(db.url, { max: 20 });
    await Promise.all(Array.from({ length: 20 }, () => many.sql`select pg_sleep(0.05)`));
    await Promise.all(Array.from({ length: 200 }, (_, i) => addPageLoad(many.sql, { path: "/", referrer: `new${i}.example` }, today())));
    await many.close();
    const n = await outside();
    expect(n).toBeGreaterThanOrEqual(200);
    expect(n).toBeLessThanOrEqual(219);
    expect((await db.sql<{ n: number }[]>`select sum(loads)::int as n from page_loads`)[0]!.n).toBe(395);
  });
});

describe("what is not a visit", () => {
  it.each<[string, Load]>([
    ["HEAD", { method: "HEAD" }],
    ["POST", { method: "POST" }],
    ["a prefetch", { headers: { "sec-purpose": "prefetch" } }],
    ["a prerender", { headers: { "sec-purpose": "prefetch;prerender" } }],
    ["an older browser's prefetch", { headers: { purpose: "prefetch" } }],
    // Next hides its own `rsc` header from the proxy: what is left is that this isn't a document.
    ["a click inside the app (RSC)", { headers: { rsc: "1", "sec-fetch-dest": "empty", accept: "*/*" } }],
    ["the same from a browser without Sec-Fetch-Dest", { headers: { rsc: "1", "sec-fetch-dest": null, accept: "*/*" } }],
    ["a frame in another page", { headers: { "sec-fetch-dest": "iframe" } }],
  ])("%s", async (_what, init) => {
    await load("/about", init);
    expect(await rows()).toEqual([]);
  });

  it("but a browser without Sec-Fetch-Dest that asks for HTML is", async () => {
    await load("/about", { headers: { "sec-fetch-dest": null } });
    expect(await rows()).toEqual(["/about (none) 1"]);
  });

  it.each([
    ["none", null],
    ["empty", ""],
    ["Google", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"],
    ["LinkedIn's preview", "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)"],
    ["Slack's preview", "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)"],
    ["Slack's images", "Slack-ImgProxy (+https://api.slack.com/robots)"],
    ["X's preview", "Twitterbot/1.0"],
    ["Facebook's preview", "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)"],
    ["Facebook's preview, browser style", "Mozilla/5.0 (compatible; facebookexternalhit/1.1)"],
    ["WhatsApp's preview", "WhatsApp/2.23.20.0 A"],
    ["a script", "curl/8.4.0"],
    ["a headless Chrome", CHROME.replace("Chrome/", "HeadlessChrome/")],
  ])("crawler: %s", async (_who, ua) => {
    await load("/about", { headers: { "user-agent": ua } });
    expect(await rows()).toEqual([]);
  });

  it.each([
    ["LinkedIn", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]/9.30"],
    ["Facebook", "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0]"],
    ["a phone whose brand ends in bot", "Mozilla/5.0 (Linux; Android 13; CUBOT X70) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36"],
  ])("but a person inside an app's browser is counted: %s", async (_app, ua) => {
    await load("/about", { headers: { "user-agent": ua } });
    expect(await rows()).toEqual(["/about (none) 1"]);
  });
});

describe("off unless PAGE_LOADS=on", () => {
  it.each([undefined, "", "off", "true"])("%j: no connection, no log line, no row", async (value) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    let connections = 0;
    const server = createServer((s) => void (connections++, s.destroy()));
    await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
    vi.stubEnv("PAGE_LOADS", value);
    vi.stubEnv("APP_DATABASE_URL", `postgres://nobody@127.0.0.1:${(server.address() as AddressInfo).port}/none`);
    vi.resetModules();
    const fresh = await import("./proxy");
    const waiting: Promise<unknown>[] = [];
    const event = { waitUntil: (p: Promise<unknown>) => waiting.push(p) } as unknown as NextFetchEvent;
    try {
      fresh.proxy(request("/about"), event);
      await Promise.all(waiting);
      expect([connections, log.mock.calls.length]).toEqual([0, 0]);
      // The same server process once it is on: it does reach for that database.
      vi.stubEnv("PAGE_LOADS", "on");
      fresh.proxy(request("/about"), event);
      await Promise.all(waiting);
      expect(connections).toBeGreaterThan(0);
    } finally {
      vi.stubEnv("PAGE_LOADS", "on");
      vi.stubEnv("APP_DATABASE_URL", db.url);
      server.close();
    }
  });
});

describe("when it can't count", () => {
  /** A fresh server process: its own pool, its own memory of what it logged. */
  async function freshProxy() {
    vi.resetModules();
    return (await import("./proxy")).proxy;
  }
  async function loadWith(fresh: typeof proxy, referer = "https://private.example/secret") {
    const waiting: Promise<unknown>[] = [];
    fresh(request("/search?q=private", { headers: { referer } }), { waitUntil: (p: Promise<unknown>) => waiting.push(p) } as unknown as NextFetchEvent);
    await Promise.all(waiting);
  }

  it("table missing: nothing thrown, one log line for many loads, and it counts once the table is there", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const fresh = await freshProxy();
    await db.sql`alter table page_loads rename to page_loads_away`;
    try {
      for (let i = 0; i < 5; i++) await loadWith(fresh);
    } finally {
      await db.sql`alter table page_loads_away rename to page_loads`;
    }
    expect(log.mock.calls).toEqual([["page loads: not counted:", "42P01"]]);
    await loadWith(fresh);
    expect(await rows()).toEqual(["/search private.example 1"]);
  });

  it("still failing an hour later: a second line", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.stubEnv("APP_DATABASE_URL", "postgres://nobody@127.0.0.1:1/none");
    try {
      const fresh = await freshProxy();
      await loadWith(fresh);
      vi.setSystemTime(Date.now() + 59 * 60_000);
      await loadWith(fresh);
      expect(log.mock.calls).toEqual([["page loads: not counted:", "ECONNREFUSED"]]);
      vi.setSystemTime(Date.now() + 2 * 60_000);
      await loadWith(fresh);
      expect(log).toHaveBeenCalledTimes(2);
    } finally {
      vi.stubEnv("APP_DATABASE_URL", db.url);
    }
  });

  it("a database that goes silent after it has worked: the wait ends, and a new connection counts", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    // Stands between the counter and Postgres, and can stop passing on what Postgres says.
    let silent = false;
    const { hostname, port } = new URL(db.url);
    const relay = createServer((client) => {
      const server = dial(Number(port || 5432), hostname);
      client.pipe(server);
      server.on("data", (d) => void (silent || client.write(d)));
      for (const [a, b] of [[client, server], [server, client]] as const) a.on("error", () => b.destroy()).on("close", () => b.destroy());
    });
    await new Promise<void>((ready) => relay.listen(0, "127.0.0.1", ready));
    const url = new URL(db.url);
    url.hostname = "127.0.0.1";
    url.port = String((relay.address() as AddressInfo).port);
    vi.stubEnv("APP_DATABASE_URL", url.toString());
    try {
      const fresh = await freshProxy();
      await loadWith(fresh);
      expect(await rows()).toEqual(["/search private.example 1"]);
      silent = true;
      const from = performance.now();
      await loadWith(fresh);
      expect(performance.now() - from).toBeLessThan(12_000);
      expect(log.mock.calls).toEqual([["page loads: not counted:", "QUERY_TIMEOUT"]]);
      silent = false;
      await loadWith(fresh, "https://after.example/");
      expect(await rows()).toContain("/search after.example 1");
    } finally {
      vi.stubEnv("APP_DATABASE_URL", db.url);
      relay.close();
    }
  });

  it("no database configured in production: logged, not thrown", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("APP_DATABASE_URL", "");
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("NODE_ENV", "production");
    try {
      await loadWith(await freshProxy());
    } finally {
      vi.stubEnv("APP_DATABASE_URL", db.url);
      vi.stubEnv("NODE_ENV", "test");
    }
    expect(log.mock.calls).toEqual([["page loads: not counted:", "DatabaseConfigError"]]);
  });
});
