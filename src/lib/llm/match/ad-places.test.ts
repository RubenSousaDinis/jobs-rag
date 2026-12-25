// The browser loads ad-places.ts and place-words.ts (PR 10r). What they say is tested in
// place.test.ts and place-words.test.ts; this is only what they pull in.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("browser-safe", () => {
  it.each(["ad-places.ts", "place-words.ts"])("%s reaches only this repo's pure modules", (entry) => {
    const files = new Set<string>();
    const packages = new Set<string>();
    const visit = (file: string) => {
      if (files.has(file)) return;
      files.add(file);
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(/^(?:import|export)\s+(type\s+)?[^;]*?from\s+"([^"]+)";/gms)) {
        if (m[1]) continue;
        if (m[2]!.startsWith(".")) visit(path.resolve(path.dirname(file), `${m[2]}.ts`));
        else packages.add(m[2]!);
      }
    };
    visit(path.resolve(__dirname, entry));
    expect([...packages]).toEqual([]);
    const rel = [...files].map((f) => path.relative(path.resolve(__dirname, "../../.."), f));
    expect(rel).toContain("lib/normalise/location.ts");
    expect(rel.filter((f) => /^lib\/(?:rag|search|ui\/server)\//.test(f))).toEqual([]);
  });
});
