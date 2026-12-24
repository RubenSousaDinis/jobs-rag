// The page check against a real local HTTP server: what `fetch` does with a redirect or a silent
// host is the runtime's behaviour, so a fake would only repeat our own assumption. PR 11f.

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { systemClock } from "./client";
import { checkPage } from "./hosted-page";

let server: Server;
let origin: string;
let seen: string[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    if (req.url === "/hangs") return;
    if (req.url === "/moved") res.writeHead(301, { location: "/elsewhere" });
    else res.writeHead(req.url === "/gone" ? 404 : 200);
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

beforeEach(() => {
  seen = [];
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

const check = (path: string, timeoutMs?: number) => checkPage(origin + path, { fetch, clock: systemClock }, timeoutMs);

it("200 is present and 404 is missing, one HEAD each", async () => {
  expect(await check("/acme")).toMatchObject({ status: "present", httpStatus: 200 });
  expect(await check("/gone")).toMatchObject({ status: "missing", httpStatus: 404 });
  expect(seen).toEqual(["HEAD /acme", "HEAD /gone"]);
});

it("a redirect is unknown and is not followed", async () => {
  expect(await check("/moved")).toMatchObject({ status: "unknown", httpStatus: 301 });
  expect(seen).toEqual(["HEAD /moved"]);
});

it("a host that never answers is unknown once the time limit passes, with no second attempt", async () => {
  const result = await check("/hangs", 100);
  expect(result).toMatchObject({ status: "unknown", httpStatus: null });
  expect(result.error).toMatch(/timeout/i);
  expect(seen).toEqual(["HEAD /hangs"]);
});
