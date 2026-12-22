// Runs the command a self-hosted container ships (shipped-command.ts) as a child process, and stops
// it as `docker stop` does: one SIGTERM to the command's own process, while the script inside is too
// busy to react. PR 1i.

import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { sleep } from "./http";
import { shippedCommand } from "./shipped-command";

const BLOCK_LOOP = pathToFileURL(path.resolve("src/service/test-support/block-loop.mjs")).href;

/**
 * How long the script stays blocked after SIGTERM was sent. The `tsx` command kills a child that
 * hasn't reacted in about 60 ms, so it has many times what it needs. The shipped command has nothing
 * to race, however long this is.
 */
const BUSY_AFTER_SIGTERM_MS = 1_000;

export interface ShippedProcess {
  child: ChildProcess;
  /** Everything printed so far, stdout and stderr, without the preload's pid line. */
  out(): string;
  gone(): boolean;
  /** The command's own exit code: what Docker sees. */
  exited: Promise<number | null>;
  /** Blocks the script's event loop; resolves once it is blocked. */
  block(): Promise<void>;
  /** Lets a blocked script go on. */
  release(): Promise<void>;
  /** On a blocked script: SIGTERM to the command, then keep it blocked for a while, then release it. */
  sigtermWhileBlocked(): Promise<void>;
  /** SIGKILL to whatever is left, and the temporary files gone. Safe to call twice. */
  cleanUp(): Promise<void>;
}

/** `args` go after the script, `imports` (`--import`) before it. `env` is all the child gets, plus PATH. */
export function spawnShipped(
  service: "service" | "crawler",
  options: { env: Record<string, string>; args?: readonly string[]; imports?: readonly string[] },
): ShippedProcess {
  const dir = mkdtempSync(path.join(tmpdir(), "jobsrag-stop-"));
  const releaseFile = path.join(dir, "release");
  // `node` is this Node. node_modules/.bin is there only so that a command changed back to `tsx` runs
  // the repo's, and fails for what it does rather than for not being found.
  const PATH = [path.resolve("node_modules/.bin"), path.dirname(process.execPath), process.env.PATH ?? ""].join(path.delimiter);
  const env = { PATH, NODE_OPTIONS: `--import=${BLOCK_LOOP}`, TEST_RELEASE_FILE: releaseFile, ...options.env } as unknown as NodeJS.ProcessEnv;
  const command = shippedCommand(service);
  const script = command.pop()!;
  const [bin, ...before] = command;
  const imports = (options.imports ?? []).flatMap((file) => ["--import", file]);
  const child = spawn(bin!, [...before, ...imports, script, ...(options.args ?? [])], { cwd: process.cwd(), env, stdio: "pipe" });

  let out = "";
  let gone = false;
  child.stdout?.on("data", (c: Buffer) => (out += c.toString()));
  child.stderr?.on("data", (c: Buffer) => (out += c.toString()));
  const exited = new Promise<number | null>((resolve) => {
    child.on("error", (err) => {
      out += `could not start ${bin}: ${err.message}\n`;
      gone = true;
      resolve(null);
    });
    // `close`, not `exit`: only then has everything it printed been read.
    child.on("close", (code) => {
      gone = true;
      resolve(code);
    });
  });
  const count = (line: string) => out.split(line).length - 1;
  const seen = async (line: string, times: number) => {
    while (count(line) < times) {
      if (gone) throw new Error(`the command ended before "${line}":\n${out}`);
      await sleep(10);
    }
  };
  const scriptPid = () => Number(/TEST: script pid (\d+)/.exec(out)?.[1] ?? 0);

  const release = async () => {
    const times = count("TEST: blocked");
    writeFileSync(releaseFile, "");
    while (!gone && count("TEST: unblocked") < times) await sleep(10);
  };

  return {
    child,
    out: () => out.replace(/^TEST: script pid \d+\n/m, ""),
    gone: () => gone,
    exited,
    async block() {
      rmSync(releaseFile, { force: true });
      const times = count("TEST: blocked") + 1;
      await seen("TEST: script pid", 1);
      process.kill(scriptPid(), "SIGUSR2");
      await seen("TEST: blocked", times);
    },
    release,
    async sigtermWhileBlocked() {
      // Only this test lets the script go, so it is still blocked here even if this process stalled.
      child.kill("SIGTERM");
      await sleep(BUSY_AFTER_SIGTERM_MS);
      await release();
    },
    async cleanUp() {
      if (!gone) {
        const pid = scriptPid();
        try {
          if (pid) process.kill(pid, "SIGKILL");
        } catch {
          // Already gone.
        }
        child.kill("SIGKILL");
        await exited;
      }
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
