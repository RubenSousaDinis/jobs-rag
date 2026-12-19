// Guard for #161: `pnpm search:bench --live` runs inside the self-hosted service image, whose build
// context (deploy/self-hosted/Dockerfile.dockerignore) drops tests, test-support and test-fixtures.
// Node loads every static import before main() runs, so one static import of a file the image
// lacks kills every mode, --live included. This walks the static import graph from the script and
// checks each local module against the dockerignore's own rules. Dynamic `import()` is not walked:
// it loads only when its branch runs, which is how the dev-only --scratch mode reaches test-support.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..");
const DOCKERIGNORE = path.join(ROOT, "deploy/self-hosted/Dockerfile.dockerignore");

interface ImageRules {
  roots: string[]; // top-level files and folders the context keeps
  excludedDirs: string[]; // `**/<dir>/**`
  excludedSuffixes: string[]; // `**/*<suffix>`
}

/** Reads the shapes the dockerignore uses today, and throws on any other so this guard can't drift silently. */
export function parseImageRules(text: string): ImageRules {
  const rules: ImageRules = { roots: [], excludedDirs: [], excludedSuffixes: [] };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#") || line === "**") continue;
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^!([\w.-]+)(\/\*\*)?$/))) rules.roots.push(m[1]!);
    else if ((m = line.match(/^\*\*\/([\w-]+)\/\*\*$/))) rules.excludedDirs.push(m[1]!);
    else if ((m = line.match(/^\*\*\/\*([\w.-]+)$/))) rules.excludedSuffixes.push(m[1]!);
    else if (/^\*\*\/\.env\*$/.test(line)) continue;
    else throw new Error(`dockerignore line this guard does not understand: ${line}`);
  }
  return rules;
}

export function inImage(rel: string, rules: ImageRules): boolean {
  const parts = rel.split("/");
  if (!rules.roots.includes(parts[0]!)) return false;
  if (parts.slice(0, -1).some((p) => rules.excludedDirs.includes(p))) return false;
  return !rules.excludedSuffixes.some((s) => rel.endsWith(s));
}

/**
 * The specifiers a module loads at startup: `import … from`, `export … from` and bare `import "x"`.
 * `import type` / `export type` are left out because tsx (esbuild) erases them.
 */
export function staticImports(source: string): string[] {
  const out: string[] = [];
  const re = /^(?:import|export)\s+(?!type\s)(?:[^;]*?\sfrom\s+)?["']([^"']+)["']/gm;
  for (const m of source.matchAll(re)) out.push(m[1]!);
  return out;
}

function resolveLocal(fromFile: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(ROOT, "src", spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else return null; // a package or a node: builtin; the image installs its dependencies
  // `base` itself first: a JSON import such as package.json is a node too, though not walked.
  for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) {
    if (path.extname(c) !== "" && existsSync(c)) return c;
  }
  throw new Error(`cannot resolve ${spec} from ${path.relative(ROOT, fromFile)}`);
}

/** The package a bare specifier names: `postgres`, `@anthropic-ai/sdk` from `@anthropic-ai/sdk/x`. */
const packageOf = (spec: string) => spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/");

/**
 * Every local module the entry loads at startup (repo-relative), and every package, each with the
 * first file that imports it.
 */
export function staticGraph(entry: string): { modules: Map<string, string>; packages: Map<string, string> } {
  const modules = new Map<string, string>([[path.relative(ROOT, entry), "(entry)"]]);
  const packages = new Map<string, string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop()!;
    const by = path.relative(ROOT, file);
    for (const spec of staticImports(readFileSync(file, "utf8"))) {
      const dep = resolveLocal(file, spec);
      if (dep === null) {
        if (!spec.startsWith("node:") && !packages.has(packageOf(spec))) packages.set(packageOf(spec), by);
        continue;
      }
      const rel = path.relative(ROOT, dep);
      if (modules.has(rel)) continue;
      modules.set(rel, by);
      if (/\.tsx?$/.test(dep)) queue.push(dep);
    }
  }
  return { modules, packages };
}

describe("staticImports", () => {
  it("finds value imports, re-exports and side-effect imports, and skips type-only and dynamic ones", () => {
    const src = [
      'import { a } from "./a";',
      "import {\n  b,\n  type B,\n} from \"../b\";",
      'import type { C } from "./c";',
      'export { d } from "./d";',
      'export type { E } from "./e";',
      'import "./f";',
      'const g = await import("./g");',
      '// import { h } from "./h" in a comment mid-line is not an import',
    ].join("\n");
    expect(staticImports(src)).toEqual(["./a", "../b", "./d", "./f"]);
  });
});

describe("the self-hosted image's file set", () => {
  const rules = parseImageRules(readFileSync(DOCKERIGNORE, "utf8"));

  it("is read from the dockerignore as it stands", () => {
    expect(rules.roots).toEqual(["package.json", "pnpm-lock.yaml", "tsconfig.json", "drizzle", "seeds", "scripts", "src"]);
    expect(rules.excludedDirs).toEqual(["test-support", "test-fixtures", "node_modules"]);
    expect(rules.excludedSuffixes).toEqual([".test.ts"]);
    expect(inImage("src/lib/rag/search.ts", rules)).toBe(true);
    expect(inImage("src/lib/rag/test-support/corpus.ts", rules)).toBe(false);
    expect(inImage("scripts/search-bench-live.test.ts", rules)).toBe(false);
    expect(inImage("fixtures/corpus/a.json", rules)).toBe(false);
  });

  const { modules, packages } = staticGraph(path.join(ROOT, "scripts/search-bench.ts"));

  it("holds every module `pnpm search:bench` loads at startup (#161)", () => {
    const missing = [...modules].filter(([rel]) => !inImage(rel, rules)).map(([rel, by]) => `${rel} (imported by ${by})`);
    expect(missing).toEqual([]);
    // The walk reached the --live modules, so an empty list means something.
    expect([...modules.keys()]).toEqual(expect.arrayContaining(["scripts/search-bench-live.ts", "scripts/search-bench-closeness.ts", "src/service/main.ts"]));
  });

  it("installs every package `pnpm search:bench` loads at startup: the image runs `pnpm install --prod`", () => {
    const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")) as { dependencies: Record<string, string> };
    const devOnly = [...packages].filter(([name]) => !(name in pkg.dependencies)).map(([name, by]) => `${name} (imported by ${by})`);
    expect(devOnly).toEqual([]);
    expect([...packages.keys()]).toContain("postgres");
  });
});
