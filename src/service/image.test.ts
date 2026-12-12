// The self-hosted image deletes the web app's packages (deploy/self-hosted/Dockerfile). That is only
// safe while nothing it runs imports them: the service, the batch scripts and src/lib. PR 5b.

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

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
