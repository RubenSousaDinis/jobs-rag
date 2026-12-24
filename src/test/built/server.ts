// Starts the build in .next on a free port, for the tests in this folder. PR 7h; its own file in 13e.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export const ROOT = path.resolve(__dirname, "../../..");

export interface BuiltApp {
  base: string;
  /** Everything it has printed so far. */
  output(): string;
  stop(): void;
}

/** `env` is added to this process' own. */
export async function startBuiltApp(env: Record<string, string> = {}): Promise<BuiltApp> {
  if (!existsSync(path.join(ROOT, ".next/BUILD_ID"))) throw new Error("No build in .next: run `pnpm build` first.");
  // Next's file run by node, not `pnpm start`: killing pnpm could leave the server behind.
  // Port 0: the system picks a free one, and Next prints it.
  const server = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", "0"], {
    cwd: ROOT,
    env: { ...process.env, ...env },
  });
  let out = "";
  const base = await new Promise<string>((resolve, reject) => {
    const read = (d: Buffer) => {
      out += d;
      const url = /http:\/\/localhost:\d+/.exec(out);
      if (url && /Ready/.test(out)) resolve(url[0]);
    };
    server.stdout.on("data", read);
    server.stderr.on("data", read);
    server.on("exit", (code) => reject(new Error(`next start exited with ${code}:\n${out}`)));
  });
  return { base, output: () => out, stop: () => void server.kill() };
}
