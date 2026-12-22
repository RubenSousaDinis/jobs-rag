// The self-hosted image deletes the web app's packages (deploy/self-hosted/Dockerfile). That is only
// safe while nothing it runs imports them: the service, the batch scripts and src/lib. PR 5b.

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { shippedCommand } from "./test-support/shipped-command";

const REMOVED = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["'](next|react|react-dom|sharp|styled-jsx|@babel\/[^"']+)(?:\/[^"']*)?["']/;

async function sources(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await sources(p)));
    else if (/\.(ts|tsx|mts|js|mjs)$/.test(entry.name) && !entry.name.includes(".test.")) out.push(p);
  }
  return out;
}

describe("the self-hosted image's removed packages", () => {
  it("are imported by nothing under scripts/, src/lib/ or src/service/", async () => {
    const files = (await Promise.all(["scripts", "src/lib", "src/service"].map((d) => sources(path.join(process.cwd(), d))))).flat();
    expect(files.length).toBeGreaterThan(50);
    const offenders: string[] = [];
    for (const f of files) {
      const m = REMOVED.exec(await readFile(f, "utf8"));
      if (m) offenders.push(`${path.relative(process.cwd(), f)}: ${m[1]}`);
    }
    expect(offenders).toEqual([]);
  });

  it("the pattern catches what it should", () => {
    expect(REMOVED.test(`import { NextResponse } from "next/server";`)).toBe(true);
    expect(REMOVED.test(`import React from 'react';`)).toBe(true);
    expect(REMOVED.test(`await import("sharp")`)).toBe(true);
    expect(REMOVED.test(`import { z } from "zod";`)).toBe(false);
    expect(REMOVED.test(`import x from "./react-helpers";`)).toBe(false);
  });
});

// The image installs production dependencies only, so a loader that is a dev dependency, or one the
// Dockerfile deletes, means a container that can't start. No other test runs without node_modules'
// dev dependencies. PR 1i.
describe("the packages the containers' start commands preload", () => {
  it.each(["service", "crawler"] as const)("%s: installed by `pnpm install --prod`, and not deleted after", async (service) => {
    const command = shippedCommand(service);
    const preloads = command.filter((_, i) => command[i - 1] === "--import");
    // node can't run a .ts file on its own (22.11), so there is at least one.
    expect(preloads.length, command.join(" ")).toBeGreaterThan(0);

    const pkg = JSON.parse(await readFile("package.json", "utf8")) as { dependencies: Record<string, string> };
    const dockerfile = await readFile("deploy/self-hosted/Dockerfile", "utf8");
    const deleted = [...dockerfile.matchAll(/node_modules\/(?:\.pnpm\/)?(@?[\w.-]+)/g)].map((m) => m[1]);
    expect(deleted).toContain("next");
    for (const name of preloads) {
      expect(Object.keys(pkg.dependencies)).toContain(name);
      const own = JSON.parse(await readFile(path.join("node_modules", name, "package.json"), "utf8")) as { dependencies?: Record<string, string> };
      for (const needed of [name, ...Object.keys(own.dependencies ?? {})]) expect(deleted).not.toContain(needed);
    }
  });
});
