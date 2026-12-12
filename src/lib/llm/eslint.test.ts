// Proves the eslint rule that keeps every Anthropic call behind the budget actually fires. PR 8.
// Lints source text under made-up paths with the repo's real config; no file is written.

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

const IMPORT_RULE = "@typescript-eslint/no-restricted-imports";
const SYNTAX_RULE = "no-restricted-syntax";

describe("only the budget can reach Anthropic", { timeout: 60_000 }, () => {
  it.each([
    ["a page importing the SDK", "src/app/page.tsx", `import Anthropic from "@anthropic-ai/sdk";\nexport const c = new Anthropic();\n`, IMPORT_RULE],
    ["a lib module importing a SDK subpath", "src/lib/rag/x.ts", `import { APIError } from "@anthropic-ai/sdk/core/error";\nexport const e = APIError;\n`, IMPORT_RULE],
    ["the budget itself importing the SDK", "src/lib/llm/budget.ts", `import Anthropic from "@anthropic-ai/sdk";\nexport const c = new Anthropic();\n`, IMPORT_RULE],
    ["a module importing the client file", "src/lib/rag/x.ts", `import { client } from "../llm/anthropic";\nexport const c = client;\n`, IMPORT_RULE],
    ["a module importing the client by alias", "src/app/api/x/route.ts", `import { client } from "@/lib/llm/anthropic";\nexport const c = client;\n`, IMPORT_RULE],
    ["a sibling importing the client", "src/lib/llm/parse.ts", `import { client } from "./anthropic";\nexport const c = client;\n`, IMPORT_RULE],
    ["a dynamic import of the SDK", "src/lib/rag/x.ts", `export const load = () => import("@anthropic-ai/sdk");\n`, SYNTAX_RULE],
    ["a require of the SDK", "scripts/x.ts", `export const A = require("@anthropic-ai/sdk");\n`, SYNTAX_RULE],
  ])("refuses %s", async (_name, file, code, rule) => {
    expect(await ruleIds(file, code)).toContain(rule);
  });

  it.each([
    ["the client file importing the SDK", "src/lib/llm/anthropic.ts", `import Anthropic from "@anthropic-ai/sdk";\nexport const client = new Anthropic();\n`],
    ["the budget importing the client file", "src/lib/llm/budget.ts", `import { client } from "./anthropic";\nexport const c = client;\n`],
    ["a type-only import of the SDK anywhere", "src/lib/rag/x.ts", `import type Anthropic from "@anthropic-ai/sdk";\nexport type M = Anthropic.Message;\n`],
  ])("allows %s", async (_name, file, code) => {
    const ids = await ruleIds(file, code);
    expect(ids).not.toContain(IMPORT_RULE);
    expect(ids).not.toContain(SYNTAX_RULE);
    expect(ids.filter((id) => id.startsWith("fatal"))).toEqual([]);
  });
});
