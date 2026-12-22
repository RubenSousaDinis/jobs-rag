// Start-up refusals and the process' error policy. PR 5b.

import { spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { installProcessPolicy, startService } from "./main";
import { sleep } from "./test-support/http";

/** Runs scripts/service.ts, the entry of `pnpm service` and the container, through the `tsx` command (no signals here), with exactly `env` (plus PATH), and collects its exit and output. */
function runEntry(env: Record<string, string>): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const tsx = path.join(process.cwd(), "node_modules", ".bin", "tsx");
    // Only PATH is inherited: no secret or key from the developer's environment reaches the child.
    const childEnv = { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv;
    const child: ChildProcess = spawn(tsx, ["scripts/service.ts"], { env: childEnv, cwd: process.cwd(), stdio: "pipe" });
    let out = "";
    child.stdout?.on("data", (c: Buffer) => (out += c.toString()));
    child.stderr?.on("data", (c: Buffer) => (out += c.toString()));
    // A service that did start would keep running: stop it so the test fails instead of hanging.
    const timer = setTimeout(() => child.kill("SIGKILL"), 15_000);
    child.on("exit", (code: number | null) => {
      clearTimeout(timer);
      resolve({ code, out });
    });
  });
}

describe("start-up", () => {
  // A dead database address: refusing must happen before any connection is tried.
  const base = { DATABASE_URL: "postgres://x:y@127.0.0.1:1/none", SEARCH_SERVICE_PORT: "0" };

  it("the process refuses to start without a secret", async () => {
    const { code, out } = await runEntry(base);
    expect(code).toBe(1);
    expect(out).toContain("refused to start: SEARCH_SERVICE_SECRET is not set");
  }, 20_000);

  it("the process refuses a secret shorter than 32 characters, and doesn't print it", async () => {
    const short = "short-secret-0123456789abcdefgh"; // 31 characters
    expect(short).toHaveLength(31);
    const { code, out } = await runEntry({ ...base, SEARCH_SERVICE_SECRET: short });
    expect(code).toBe(1);
    expect(out).toContain("shorter than 32 characters");
    expect(out).not.toContain(short);
  }, 20_000);

  it("whitespace doesn't count towards the length", async () => {
    await expect(startService({ ...base, SEARCH_SERVICE_SECRET: `  ${"a".repeat(31)}  ` })).rejects.toThrow(/shorter than 32/);
  });

  it("a bad port is refused", async () => {
    await expect(startService({ ...base, SEARCH_SERVICE_SECRET: "a".repeat(32), SEARCH_SERVICE_PORT: "eighty" })).rejects.toThrow(/SEARCH_SERVICE_PORT/);
  });
});

describe("installProcessPolicy", () => {
  function setup() {
    const proc = new EventEmitter();
    const logs: string[] = [];
    const exits: number[] = [];
    let stops = 0;
    installProcessPolicy(proc as never, {
      log: (l) => logs.push(l),
      stop: async () => {
        stops++;
      },
      exit: (c) => exits.push(c),
    });
    return { proc, logs, exits, stops: () => stops };
  }

  it("an unhandled rejection is logged by kind only, and the process keeps serving", async () => {
    const { proc, logs, exits, stops } = setup();
    proc.emit("unhandledRejection", Object.assign(new Error("secret MARKER-rej text"), { code: "ECONNRESET" }));
    await sleep(10);
    expect(logs).toEqual(["unhandled rejection: ECONNRESET; still serving"]);
    expect(exits).toEqual([]);
    expect(stops()).toBe(0);
  });

  it("an uncaught exception stops gracefully and exits 1, logging no message", async () => {
    const { proc, logs, exits, stops } = setup();
    proc.emit("uncaughtException", new TypeError("MARKER-exc"));
    await sleep(10);
    expect(logs).toEqual(["uncaught exception: TypeError; stopping"]);
    expect(stops()).toBe(1);
    expect(exits).toEqual([1]);
  });

  it("SIGTERM stops gracefully and exits 0, once", async () => {
    const { proc, exits, stops } = setup();
    proc.emit("SIGTERM");
    proc.emit("SIGTERM");
    await sleep(10);
    expect(stops()).toBe(1);
    expect(exits).toEqual([0]);
  });
});
