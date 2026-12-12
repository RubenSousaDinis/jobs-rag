// `pnpm db:check`: fails when `src/lib/db/schema.ts` and the committed migrations disagree. PR 1.
//
// How: copy `drizzle/` to a scratch folder, run `drizzle-kit generate` against the copy, and read
// what it says. If it wanted to write a new migration, someone changed schema.ts without running
// `pnpm db:generate` (or edited a snapshot by hand). Runs in CI with no database.
//
// Pitfall found while writing this: drizzle-kit 0.31 exits 0 even when it crashes (e.g. on an
// absolute `--out` path), so the exit code proves nothing. Only its "No schema changes" line
// counts as a pass.

import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
// Relative to the repo root: drizzle-kit mangles absolute --out paths. Inside node_modules so it
// is git-ignored and never mistaken for a real migration folder.
const scratchRel = path.join("node_modules", ".cache", "jobs-rag-drift-check");
const outRel = path.join(scratchRel, "drizzle");
const out = path.join(root, outRel);

rmSync(path.join(root, scratchRel), { recursive: true, force: true });
mkdirSync(path.join(root, scratchRel), { recursive: true });

let failed = false;
try {
  cpSync(path.join(root, "drizzle"), out, { recursive: true });
  const before = readdirSync(out).filter((f) => f.endsWith(".sql"));
  const output = execFileSync(
    path.join(root, "node_modules", ".bin", "drizzle-kit"),
    ["generate", "--dialect", "postgresql", "--schema", "./src/lib/db/schema.ts", "--out", outRel],
    { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const added = readdirSync(out).filter((f) => f.endsWith(".sql") && !before.includes(f));
  if (added.length > 0) {
    console.error(`schema.ts differs from drizzle/: generate wanted to add ${added.join(", ")}.`);
    console.error("Run `pnpm db:generate` and commit the new migration.");
    failed = true;
  } else if (!output.includes("No schema changes")) {
    console.error("drizzle-kit generate did not confirm the schema is unchanged. Its output:");
    console.error(output);
    failed = true;
  } else {
    console.log(`schema.ts matches drizzle/ (${before.length} migration(s))`);
  }
} catch (error) {
  console.error(error);
  failed = true;
} finally {
  rmSync(path.join(root, scratchRel), { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
