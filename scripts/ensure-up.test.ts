// PR 5u (#210): deploy/self-hosted/ensure-up.sh brings the self-hosted stack back after a Docker
// daemon restart, and must never do anything else. Each case copies the real script into a
// throwaway repo (the way the README installs a copy) and runs it with a fake `docker` first on
// PATH. The fake records every call and answers `info` and `compose ps` per scenario. The copy
// differs from the real script in one string: the fallback `/usr/local/bin/docker` points into the
// sandbox, so no case can reach a real docker, and the root script needs no setting for it.

import { spawn, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = path.resolve(__dirname, "../deploy/self-hosted/ensure-up.sh");
const FALLBACK = "/usr/local/bin/docker";
const dirs: string[] = [];

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

// The fake records "<cwd> | <COMPOSE_PROJECT_NAME> | <argv>" per call. `info` obeys FAKE_INFO
// (ok, ok-error, fail, fail-stdout, fail-plain, hang, or exit:N). `fail` is client 28.0.1 without a
// daemon, as recorded; `fail-stdout` is 20.10, from docker/cli's source. `compose ... ps` prints FAKE_RUNNING one service per line, the way
// `docker compose ps --services` does; `compose ... up` touches FAKE_UP_MARK and, with
// FAKE_UP_HANG=1, hangs like a stuck `up`.
const FAKE_DOCKER = `#!/usr/bin/env bash
echo "$PWD | \${COMPOSE_PROJECT_NAME:-} | $*" >> "$FAKE_CALLS"
case "$1" in
  info)
    case "\${FAKE_INFO:-ok}" in
      ok) exit 0 ;;
      ok-error) echo "ERROR: a line in a healthy answer"; exit 0 ;;
      fail) printf 'Client:\n Version: 28.0.1\n\nServer:\n'
        printf 'ERROR: Cannot connect to the Docker daemon at unix:///x.sock. Is the docker daemon running?\nerrors pretty printing info\n' >&2; exit 1 ;;
      fail-stdout) printf 'Client:\n\nServer:\nERROR: Cannot connect to the Docker daemon at unix:///x.sock. Is the docker daemon running?\n'
        echo "errors pretty printing info" >&2; exit 1 ;;
      fail-plain) printf 'warning: x\n  context "x":   not found \n' >&2; exit 1 ;;
      hang) echo "waiting for the daemon" >&2; exec sleep 30 ;;
      exit:*) exit "\${FAKE_INFO#exit:}" ;;
    esac ;;
  compose)
    for a in "$@"; do
      if [ "$a" = ps ]; then
        [ "\${FAKE_PS_FAIL:-0}" = 1 ] && { printf 'warning: x\n  no configuration file provided:   not found  \n' >&2; exit 14; }
        for s in \${FAKE_RUNNING:-}; do echo "$s"; done
        exit 0
      fi
      if [ "$a" = up ]; then
        touch "$FAKE_UP_MARK"
        [ "\${FAKE_UP_HANG:-0}" = 1 ] && sleep 30
        [ "\${FAKE_UP_EXIT:-0}" != 0 ] && printf ' Container db  Starting\n  Error response from daemon: port is   already allocated \n' >&2
        exit "\${FAKE_UP_EXIT:-0}"
      fi
    done ;;
esac
exit 0
`;

interface Sandbox {
  root: string;
  repo: string;
  script: string;
  calls: string;
  log: string;
  upMark: string;
  /** Where this copy of the script looks when docker isn't on PATH; empty unless a case fills it. */
  fallback: string;
  env: NodeJS.ProcessEnv;
}

function sandbox(extraEnv: Record<string, string> = {}): Sandbox {
  const root = mkdtempSync(path.join(os.tmpdir(), "ensure-up-"));
  dirs.push(root);
  const repo = path.join(root, "repo");
  const deployDir = path.join(repo, "deploy/self-hosted");
  mkdirSync(deployDir, { recursive: true });
  const script = path.join(deployDir, "ensure-up.sh");
  const fallback = path.join(root, "fallback/docker");
  mkdirSync(path.dirname(fallback));
  const parts = readFileSync(SCRIPT, "utf8").split(`"${FALLBACK}"`);
  if (parts.length !== 2) throw new Error(`expected "${FALLBACK}" once in ensure-up.sh`);
  writeFileSync(script, parts.join(`"${fallback}"`), { mode: 0o755 });
  const bin = path.join(root, "bin");
  mkdirSync(bin);
  writeFileSync(path.join(bin, "docker"), FAKE_DOCKER, { mode: 0o755 });
  const calls = path.join(root, "calls.txt");
  const upMark = path.join(root, "up-started");
  return {
    fallback,
    upMark,
    root,
    repo,
    script,
    calls,
    log: path.join(root, "ensure-up.log"),
    env: {
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      HOME: root,
      NODE_ENV: "test",
      FAKE_CALLS: calls,
      FAKE_UP_MARK: upMark,
      ...extraEnv,
    },
  };
}

function run(sb: Sandbox, args: string[] = []) {
  const r = spawnSync("bash", [sb.script, ...args], { env: sb.env, encoding: "utf8", timeout: 20_000 });
  return { code: r.status ?? -1, stderr: r.stderr };
}

/** The recorded argv of each docker call, without the cwd and project columns. */
function argvs(sb: Sandbox): string[] {
  return rawCalls(sb).map((l) => l.split(" | ")[2] ?? "");
}

function rawCalls(sb: Sandbox): string[] {
  if (!existsSync(sb.calls)) return [];
  return readFileSync(sb.calls, "utf8").trim().split("\n").filter(Boolean);
}

function logLines(sb: Sandbox): string[] {
  if (!existsSync(sb.log)) return [];
  return readFileSync(sb.log, "utf8").trim().split("\n").filter(Boolean);
}

/** The log lines without their timestamps. */
function messages(sb: Sandbox): string[] {
  return logLines(sb).map((l) => l.replace(/^\S+ /, ""));
}

/** Puts a `timeout` first on PATH, so a case doesn't depend on which one the machine has. */
function fakeTimeout(sb: Sandbox, body: string) {
  writeFileSync(path.join(sb.root, "bin/timeout"), `#!/bin/sh\ns=$1; shift\n${body}\n`, { mode: 0o755 });
}

/**
 * A PATH with the tools the script needs and no docker or timeout. Links, not /usr/bin itself,
 * because CI runners have a real docker there.
 */
function barePath(sb: Sandbox) {
  const bare = path.join(sb.root, "bare");
  mkdirSync(bare);
  const tools =
    "bash sh env basename cat chmod cut date dirname find flock grep mkdir mktemp mv rm rmdir sleep tail touch tr wc";
  for (const tool of tools.split(" ")) {
    const dir = (process.env.PATH ?? "").split(":").find((d) => path.isAbsolute(d) && existsSync(path.join(d, tool)));
    if (dir) symlinkSync(path.join(dir, tool), path.join(bare, tool)); // flock is missing on macOS
  }
  sb.env.PATH = bare;
}

const PS = "compose --profile schedule ps --status running --services";
const UP_CORE = "compose up -d --no-build --no-recreate db service";
const UP_CRAWLER = "compose --profile schedule up -d --no-build --no-recreate --no-deps crawler";
const FORBIDDEN = /\b(build|down|rm|pull|restart|stop|kill|exec|run)\b(?!-)/;

/** Every call ever made must be info, ps, or one of the two up calls; nothing destructive. */
function expectOnlySafeCalls(sb: Sandbox) {
  for (const a of argvs(sb)) {
    expect([`info`, PS, UP_CORE, UP_CRAWLER]).toContain(a);
    expect(a.replace("--no-build", "")).not.toMatch(FORBIDDEN);
  }
}

describe("ensure-up.sh", () => {
  it("does nothing and stays quiet when every expected service is running", () => {
    const sb = sandbox({ FAKE_RUNNING: "db service crawler" });
    const r = run(sb);
    expect(r.code).toBe(0);
    expect(argvs(sb)).toEqual(["info", PS]);
    expect(logLines(sb)).toEqual([]);
  });

  it("brings the core services and then the crawler back when a core service is down", () => {
    const sb = sandbox({ FAKE_RUNNING: "db crawler" });
    const r = run(sb);
    expect(r.code).toBe(0);
    expect(argvs(sb)).toEqual(["info", PS, UP_CORE, UP_CRAWLER]);
    // Compose runs from <repo>/deploy/self-hosted, so it picks up compose.yaml and .env there.
    for (const l of rawCalls(sb)) expect(l.split(" | ")[0]).toBe(path.join(sb.repo, "deploy/self-hosted"));
    const log = logLines(sb);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ /);
    expect(log[0]).toContain("down: service");
    expect(log[0]).toContain("up core exit=0");
    expect(log[0]).toContain("up crawler exit=0");
    expectOnlySafeCalls(sb);
  });

  it("matches service names exactly: a running db-backup does not mean db is up", () => {
    const sb = sandbox({ FAKE_RUNNING: "db-backup service crawler" });
    expect(run(sb).code).toBe(0);
    expect(argvs(sb)).toEqual(["info", PS, UP_CORE, UP_CRAWLER]);
    expect(logLines(sb)[0]).toContain("down: db;");
  });

  it("resolves a relative repo argument before placing the log and running compose", () => {
    const sb = sandbox({ FAKE_RUNNING: "db crawler" });
    const r = spawnSync("bash", [sb.script, "repo"], { cwd: sb.root, env: sb.env, encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(logLines(sb)).toHaveLength(1); // beside the repo, not inside deploy/self-hosted
    expect(existsSync(path.join(sb.repo, "deploy/self-hosted/ensure-up.log"))).toBe(false);
    // Node spawns with the physical cwd (/private/var on macOS), so compare physical paths.
    const composeDir = path.join(realpathSync(sb.repo), "deploy/self-hosted");
    for (const l of rawCalls(sb)) expect(l.split(" | ")[0]).toBe(composeDir);
  });

  it("starts only the crawler when only the crawler is down", () => {
    const sb = sandbox({ FAKE_RUNNING: "db service" });
    expect(run(sb).code).toBe(0);
    expect(argvs(sb)).toEqual(["info", PS, UP_CRAWLER]);
    expect(logLines(sb)[0]).toContain("down: crawler");
  });

  it("logs a failing up with its exit code and exits non-zero", () => {
    const sb = sandbox({ FAKE_RUNNING: "", FAKE_UP_EXIT: "17" });
    expect(run(sb).code).not.toBe(0);
    // The last stderr line, trimmed and squeezed, says why without a shell on the server.
    expect(logLines(sb)[0]).toContain("up core exit=17 (Error response from daemon: port is already allocated)");
    expectOnlySafeCalls(sb);
  });

  const NO_DAEMON = "ERROR: Cannot connect to the Docker daemon at unix:///x.sock. Is the docker daemon running?";
  it.each([
    ["the ERROR line on stderr, not the generic line after it", "fail", NO_DAEMON],
    ["the ERROR line on stdout, where client 20.10 prints it", "fail-stdout", NO_DAEMON],
    ["the last stderr line when there is no ERROR line", "fail-plain", 'context "x": not found'],
  ])("says why docker info failed, and makes no compose call: %s", (_name, info, reason) => {
    const sb = sandbox({ FAKE_INFO: info });
    expect(run(sb).code).toBe(0);
    expect(argvs(sb)).toEqual(["info"]);
    expect(messages(sb)).toEqual([`skip: daemon not ready: docker info exit=1 (${reason})`]);
  });

  it("logs nothing when docker info succeeds, even with an ERROR line in its output", () => {
    const sb = sandbox({ FAKE_INFO: "ok-error", FAKE_RUNNING: "db service crawler" });
    expect(run(sb).code).toBe(0);
    expect(argvs(sb)).toEqual(["info", PS]);
    expect(logLines(sb)).toEqual([]);
  });

  // GNU `timeout` exits 124. An older busybox one becomes the command and has a child send it
  // SIGTERM, so the shell sees 143 and adds its own "Terminated" line, which must not hide docker's.
  it.each([
    ["GNU", 124, '"$@" & c=$!; sleep "$s"; kill -TERM $c; exit 124'],
    ["old busybox", 143, '( sleep "$s"; kill -TERM $$ ) >/dev/null 2>&1 & exec "$@"'],
  ])("names a timeout as one, with %s timeout's exit code", (_name, code, body) => {
    const sb = sandbox({ FAKE_INFO: "hang", ENSURE_UP_INFO_TIMEOUT: "1" });
    fakeTimeout(sb, body);
    const t0 = Date.now();
    expect(run(sb).code).toBe(0);
    expect(Date.now() - t0).toBeLessThan(10_000);
    expect(argvs(sb)).toEqual(["info"]);
    expect(messages(sb)).toEqual([
      `skip: daemon not ready: docker info timed out after 1s, exit=${code} (waiting for the daemon)`,
    ]);
  });

  const hasTimeout = spawnSync("sh", ["-c", "command -v timeout"]).status === 0;
  it.skipIf(!hasTimeout)("names a timeout as one with this machine's real timeout", () => {
    const sb = sandbox({ FAKE_INFO: "hang", ENSURE_UP_INFO_TIMEOUT: "1" });
    expect(run(sb).code).toBe(0);
    expect(messages(sb)[0]).toMatch(/^skip: daemon not ready: docker info timed out after 1s, exit=(124|143) /);
  });

  it.each([124, 143])("does not call docker's own quick exit %i a timeout", (code) => {
    const sb = sandbox({ FAKE_INFO: `exit:${code}` });
    fakeTimeout(sb, 'exec "$@"');
    expect(run(sb).code).toBe(0);
    expect(messages(sb)).toEqual([`skip: daemon not ready: docker info exit=${code}`]);
  });

  it("does not claim a timeout when there is no timeout command", () => {
    const sb = sandbox({ FAKE_INFO: "exit:124", ENSURE_UP_INFO_TIMEOUT: "0" });
    barePath(sb);
    sb.env.DOCKER = path.join(sb.root, "bin/docker");
    expect(run(sb).code).toBe(0);
    expect(messages(sb)).toEqual(["skip: daemon not ready: docker info exit=124"]);
  });

  it("finds docker in the fallback folder when PATH lacks it, and stays quiet when all is running", () => {
    const sb = sandbox({ FAKE_RUNNING: "db service crawler" });
    barePath(sb);
    writeFileSync(sb.fallback, FAKE_DOCKER, { mode: 0o755 });
    expect(run(sb).code).toBe(0);
    expect(argvs(sb)).toEqual(["info", PS]);
    expect(logLines(sb)).toEqual([]);
  });

  it("starts what is down with the docker from the fallback folder", () => {
    const sb = sandbox({ FAKE_RUNNING: "db crawler" });
    barePath(sb);
    writeFileSync(sb.fallback, FAKE_DOCKER, { mode: 0o755 });
    expect(run(sb).code).toBe(0);
    expect(argvs(sb)).toEqual(["info", PS, UP_CORE, UP_CRAWLER]);
    expect(messages(sb)).toEqual(["down: service; up core exit=0; up crawler exit=0"]);
  });

  it("prefers the docker on PATH to the fallback", () => {
    const sb = sandbox({ FAKE_RUNNING: "db service crawler" });
    writeFileSync(sb.fallback, "#!/bin/sh\nexit 9\n", { mode: 0o755 });
    expect(run(sb).code).toBe(0);
    expect(argvs(sb)).toEqual(["info", PS]);
  });

  it("logs an error with the PATH, not 'daemon not ready', when docker is nowhere", () => {
    const sb = sandbox();
    barePath(sb);
    expect(run(sb).code).toBe(1);
    expect(messages(sb)).toEqual([`error: docker not found on PATH=${sb.env.PATH}`]);
  });

  it("logs an error naming an explicit DOCKER that can't be run, and doesn't try the fallback", () => {
    const sb = sandbox();
    writeFileSync(sb.fallback, FAKE_DOCKER, { mode: 0o755 });
    const missing = path.join(sb.root, "no-such-docker");
    const notExecutable = path.join(sb.root, "plain-file");
    writeFileSync(notExecutable, "", { mode: 0o644 });
    for (const [docker, code] of [[missing, 127], [notExecutable, 126]] as const) {
      rmSync(sb.log, { force: true });
      sb.env.DOCKER = docker;
      expect(run(sb).code).toBe(1);
      expect(messages(sb)).toHaveLength(1);
      expect(messages(sb)[0]).toContain(`error: can't run DOCKER=${docker}, exit=${code} (`);
    }
    expect(argvs(sb)).toEqual([]);
  });

  it("still skips on a hold file or a held lock when docker is nowhere", async () => {
    const sb = sandbox();
    const hold = path.join(sb.repo, ".hold-ensure-up");
    writeFileSync(hold, "");
    const lockHolder = sandbox({ FAKE_RUNNING: "", FAKE_UP_HANG: "1" });
    const first = spawn("bash", [lockHolder.script], { env: lockHolder.env, detached: true, stdio: "ignore" });
    try {
      for (let i = 0; i < 100 && !existsSync(lockHolder.upMark); i++) await new Promise((r) => setTimeout(r, 50));
      expect(existsSync(lockHolder.upMark)).toBe(true);
      barePath(sb);
      barePath(lockHolder);
      expect(run(sb).code).toBe(0);
      expect(messages(sb)).toEqual([`skip: hold file ${hold} present`]);
      expect(run(lockHolder).code).toBe(0);
      expect(messages(lockHolder)).toEqual(["skip: lock held by another run"]);
    } finally {
      process.kill(-(first.pid as number), "SIGKILL");
    }
  });

  it("does nothing at all while the hold file exists", () => {
    const sb = sandbox({ FAKE_RUNNING: "" });
    writeFileSync(path.join(sb.repo, ".hold-ensure-up"), "");
    expect(run(sb).code).toBe(0);
    expect(argvs(sb)).toEqual([]);
    expect(logLines(sb)[0]).toContain("hold file");
  });

  it("does nothing when compose ps fails, rather than guessing what is down", () => {
    const sb = sandbox({ FAKE_PS_FAIL: "1" });
    expect(run(sb).code).not.toBe(0);
    expect(argvs(sb)).toEqual(["info", PS]);
    expect(logLines(sb)[0]).toContain("ps exit=14 (no configuration file provided: not found)");
  });

  it("does not stack on a run whose up is hung", async () => {
    const sb = sandbox({ FAKE_RUNNING: "", FAKE_UP_HANG: "1" });
    const first = spawn("bash", [sb.script], { env: sb.env, detached: true, stdio: "ignore" });
    try {
      const mark = sb.upMark;
      for (let i = 0; i < 100 && !existsSync(mark); i++) await new Promise((r) => setTimeout(r, 50));
      expect(existsSync(mark)).toBe(true);
      const before = argvs(sb).length;
      expect(run(sb).code).toBe(0);
      expect(argvs(sb).length).toBe(before); // the second run made no docker call
      expect(logLines(sb).some((l) => l.includes("lock held"))).toBe(true);
    } finally {
      process.kill(-(first.pid as number), "SIGKILL");
    }
  });

  // Without flock (macOS) the lock is a directory; a run killed mid-way leaves it behind, and it
  // must not block the watchdog forever. Linux CI takes the flock branch instead.
  const hasFlock = spawnSync("sh", ["-c", "command -v flock"]).status === 0;
  it.skipIf(hasFlock)("skips on a fresh mkdir lock but clears one older than the stale cutoff", () => {
    const sb = sandbox({ FAKE_RUNNING: "", ENSURE_UP_LOCK_STALE_MIN: "60" });
    const lock = path.join(sb.repo, ".ensure-up.lock");
    mkdirSync(lock);
    expect(run(sb).code).toBe(0);
    expect(argvs(sb)).toEqual([]);
    const twoHoursAgo = new Date(Date.now() - 2 * 3600_000);
    utimesSync(lock, twoHoursAgo, twoHoursAgo);
    expect(run(sb).code).toBe(0);
    expect(argvs(sb)).toEqual(["info", PS, UP_CORE, UP_CRAWLER]);
    expect(existsSync(lock)).toBe(false); // released on exit
  });

  it("takes the repo from its first argument, for the root-owned copy outside the repo", () => {
    const sb = sandbox({ FAKE_RUNNING: "" });
    const elsewhere = path.join(sb.root, "installed/ensure-up.sh");
    mkdirSync(path.dirname(elsewhere));
    copyFileSync(sb.script, elsewhere);
    const r = spawnSync("bash", [elsewhere, sb.repo], { env: sb.env, encoding: "utf8" });
    expect(r.status).toBe(0);
    for (const l of rawCalls(sb)) expect(l.split(" | ")[0]).toBe(path.join(sb.repo, "deploy/self-hosted"));
    expect(logLines(sb)).toHaveLength(1); // default log sits beside the repo given, not the copy
  });

  it("reads the service list and log path from the environment, and passes compose env through", () => {
    const sb = sandbox({
      FAKE_RUNNING: "db service crawler",
      ENSURE_UP_SERVICES: "db service tunnel",
      COMPOSE_PROJECT_NAME: "some-project",
    });
    const customLog = path.join(sb.root, "custom.log");
    sb.env.ENSURE_UP_LOG = customLog;
    expect(run(sb).code).toBe(0);
    expect(argvs(sb)).toEqual([
      "info",
      PS,
      "compose up -d --no-build --no-recreate db service tunnel",
      UP_CRAWLER,
    ]);
    expect(rawCalls(sb).every((l) => l.split(" | ")[1] === "some-project")).toBe(true);
    expect(readFileSync(customLog, "utf8")).toContain("down: tunnel");
  });

  it("refuses to write through a log that is a symlink", () => {
    const sb = sandbox({ FAKE_RUNNING: "" });
    const target = path.join(sb.root, "victim");
    writeFileSync(target, "precious\n");
    symlinkSync(target, sb.log);
    const r = run(sb);
    expect(readFileSync(target, "utf8")).toBe("precious\n");
    expect(r.stderr).toContain("symlink");
  });

  it("keeps the log to its last 500 lines", () => {
    const sb = sandbox({ FAKE_RUNNING: "" });
    writeFileSync(sb.log, Array.from({ length: 700 }, (_, i) => `old ${i}`).join("\n") + "\n");
    expect(run(sb).code).toBe(0);
    const log = logLines(sb);
    expect(log).toHaveLength(500);
    expect(log[log.length - 1]).toContain("up core exit=0");
    expect(log[0]).toBe("old 201");
  });
});
