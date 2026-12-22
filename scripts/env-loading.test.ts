// The batch commands a fork runs read `.env.local` (PR 13c, #199), through Node's
// --env-file-if-exists, passed by tsx or, for `pnpm service` (PR 1i), given to node itself. The loader
// is Node's; what is ours, and tested here, is that the quickstart's scripts ask for it and that tsx
// hands the flag on with the shell still winning.

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = promisify(execFile);
const ROOT = path.resolve(import.meta.dirname, "..");
const TSX = path.join(ROOT, "node_modules", ".bin", "tsx");

/** Every `pnpm` command the README's "Run your own" quickstart runs, except `pnpm dev` (Next reads it). */
const QUICKSTART_SCRIPTS = [
  "db:migrate",
  "tenants:sync",
  "crawl",
  "embed",
  "term-stats",
  "search",
  "service",
  "eval",
  "dev:setup",
] as const;

describe("package.json", () => {
  it("loads .env.local, if present, for every quickstart batch command", async () => {
    const pkg = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> };
    for (const name of QUICKSTART_SCRIPTS) {
      // `service` runs node itself, which has the same flag: see the Dockerfile's CMD (PR 1i).
      const form = name === "service" ? /^node --env-file-if-exists=\.env\.local --import tsx scripts\// : /^tsx --env-file-if-exists=\.env\.local scripts\//;
      expect(pkg.scripts[name], name).toMatch(form);
    }
  });
});

describe("tsx --env-file-if-exists", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "jobsrag-env-"));
    await writeFile(path.join(dir, ".env.local"), "ENV13C_SHELL=from-file\nENV13C_FILE=from-file\n");
    await writeFile(path.join(dir, "print.ts"), "console.log(`${process.env.ENV13C_SHELL}|${process.env.ENV13C_FILE}`);\n");
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const printEnv = (env: Record<string, string>) =>
    run(TSX, ["--env-file-if-exists=.env.local", "print.ts"], {
      cwd: dir,
      // Only PATH from this shell, so nothing the test runner inherited can stand in for the file.
      env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv,
    });

  it("fills what the shell left unset, and never overrides a variable the shell set", async () => {
    const { stdout } = await printEnv({ ENV13C_SHELL: "from-shell" });
    expect(stdout.trim()).toBe("from-shell|from-file");
  }, 30_000);

  it("runs without the file", async () => {
    await rm(path.join(dir, ".env.local"));
    const { stdout } = await printEnv({});
    expect(stdout.trim()).toBe("undefined|undefined");
  }, 30_000);
});
