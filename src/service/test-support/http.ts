// Small HTTP helpers for the search service tests. PR 5b.
//
// Raw `node:http` and raw sockets rather than fetch: the tests need to send exactly the headers they
// mean (fetch adds its own), to send a body only in part, and to watch when the server closes.

import { randomBytes } from "node:crypto";
import http from "node:http";
import net from "node:net";

/** A fresh 64-character secret per test run. Never a real one. */
export const testSecret = () => randomBytes(32).toString("hex");

export interface Response {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

export function request(
  port: number,
  opts: { method?: string; path?: string; headers?: Record<string, string>; body?: string | Buffer } = {},
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, method: opts.method ?? "GET", path: opts.path ?? "/", headers: opts.headers, agent: false },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end(opts.body);
  });
}

/** POST /v1/search with the given secret (or none) and a JSON body. */
export function postSearch(port: number, body: unknown, secret: string | null, extra: Record<string, string> = {}): Promise<Response> {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return request(port, {
    method: "POST",
    path: "/v1/search",
    headers: {
      "content-type": "application/json",
      ...(secret === null ? {} : { authorization: `Bearer ${secret}` }),
      ...extra,
    },
    body: text,
  });
}

/** POST /v1/residence, as postSearch does. */
export function postResidence(port: number, body: unknown, secret: string | null): Promise<Response> {
  return request(port, {
    method: "POST",
    path: "/v1/residence",
    headers: { "content-type": "application/json", ...(secret === null ? {} : { authorization: `Bearer ${secret}` }) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

export interface RawConnection {
  socket: net.Socket;
  /** Everything the server sent so far. */
  received(): string;
  /** Resolves when the server has sent at least one complete status line. */
  firstLine: Promise<string>;
  /** Resolves with milliseconds since connect when the socket closes. */
  closed: Promise<number>;
}

/** A raw TCP connection: write what you like, see what comes back and when it closes. */
export function rawConnection(port: number): Promise<RawConnection> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, "127.0.0.1");
    let data = "";
    const t0 = Date.now();
    let lineResolve: (l: string) => void;
    const firstLine = new Promise<string>((r) => (lineResolve = r));
    const closed = new Promise<number>((r) => socket.on("close", () => r(Date.now() - t0)));
    socket.on("data", (c) => {
      data += c.toString("latin1");
      const nl = data.indexOf("\r\n");
      if (nl >= 0) lineResolve(data.slice(0, nl));
    });
    // A reset after the server closes is expected in these tests; the assertions look at what arrived.
    socket.on("error", () => {});
    socket.once("connect", () => resolve({ socket, received: () => data, firstLine, closed }));
    socket.once("error", reject);
  });
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Rejects if `p` hasn't settled within `ms`. */
export function within<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what}: not within ${ms} ms`)), ms);
    p.then(
      (v) => (clearTimeout(timer), resolve(v)),
      (e: unknown) => (clearTimeout(timer), reject(e)),
    );
  });
}
