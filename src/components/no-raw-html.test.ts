// Proves the eslint rule that keeps raw HTML off the pages fires, and that no page or component uses
// it today. PR 7; handoff section 1. Lints source text under made-up paths with the repo's config.

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

let eslint: ESLint;
beforeAll(() => {
  eslint = new ESLint({ cwd: process.cwd() });
});

async function ruleIds(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => m.ruleId ?? `fatal: ${m.message}`);
}

const RULE = "no-restricted-syntax";
const JSX = `export function X({ t }: { t: string }) {\n  return <p dangerouslySetInnerHTML={{ __html: t }} />;\n}\n`;
const SPREAD = `import { createElement } from "react";\nexport const x = (t: string) => createElement("p", { dangerouslySetInnerHTML: { __html: t } });\n`;

describe("no raw HTML on the pages", { timeout: 60_000 }, () => {
  it.each([
    ["a component", "src/components/x.tsx", JSX],
    ["a page", "src/app/search/x.tsx", JSX],
    ["createElement props", "src/components/y.tsx", SPREAD],
  ])("refuses it in %s", async (_name, file, code) => {
    expect(await ruleIds(file, code)).toContain(RULE);
  });

  it("still refuses a dynamic import of the Anthropic SDK there (PR 8's rule is kept)", async () => {
    expect(await ruleIds("src/app/x.tsx", `export const load = () => import("@anthropic-ai/sdk");\n`)).toContain(RULE);
  });

  it("allows plain text children", async () => {
    const ids = await ruleIds("src/components/z.tsx", `export function X({ t }: { t: string }) {\n  return <p>{t}</p>;\n}\n`);
    expect(ids).not.toContain(RULE);
    expect(ids.filter((id) => id.startsWith("fatal"))).toEqual([]);
  });

  it("appears nowhere under src/app or src/components", () => {
    const files = ["src/app", "src/components"].flatMap((dir) => walk(path.join(process.cwd(), dir)));
    const offenders = files.filter((f) => !f.endsWith(".test.ts") && !f.endsWith(".test.tsx") && readFileSync(f, "utf8").includes("dangerouslySetInnerHTML"));
    expect(files.length).toBeGreaterThan(5);
    expect(offenders).toEqual([]);
  });
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : /\.(tsx?|jsx?)$/.test(name) ? [full] : [];
  });
}
