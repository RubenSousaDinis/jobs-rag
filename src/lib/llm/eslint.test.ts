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

// PR 10a, review round 1: the libraries run in scripts too; src/lib/ui is server-only page code.
describe("src/lib/llm, rag and search never import from src/lib/ui", { timeout: 60_000 }, () => {
  it.each([
    ["the CV match, relative", "src/lib/llm/match/retrieve.ts", `import { quotedPassage } from "../../ui/job-facts";\nexport const q = quotedPassage;\n`],
    ["rag, relative", "src/lib/rag/x.ts", `import { noteView } from "../ui/note";\nexport const n = noteView;\n`],
    ["search, by alias", "src/lib/search/x.ts", `import { noteView } from "@/lib/ui/note";\nexport const n = noteView;\n`],
    ["a type-only import", "src/lib/llm/x.ts", `import type { NoteView } from "../ui/note";\nexport type N = NoteView;\n`],
    ["the budget", "src/lib/llm/budget.ts", `import { noteView } from "../ui/note";\nexport const n = noteView;\n`],
    ["the client file", "src/lib/llm/anthropic.ts", `import { noteView } from "../ui/note";\nexport const n = noteView;\n`],
  ])("refuses %s", async (_name, file, code) => {
    expect(await ruleIds(file, code)).toContain(IMPORT_RULE);
  });

  it.each([
    ["the UI importing rag", "src/lib/ui/x.ts", `import { isFactsPassage } from "../rag/facts";\nexport const f = isFactsPassage;\n`],
    ["a page importing the UI", "src/app/x/page.tsx", `import { noteView } from "@/lib/ui/note";\nexport const n = noteView;\n`],
    ["the CV match importing rag", "src/lib/llm/match/x.ts", `import { isFactsPassage } from "../../rag/facts";\nexport const f = isFactsPassage;\n`],
  ])("allows %s", async (_name, file, code) => {
    expect(await ruleIds(file, code)).not.toContain(IMPORT_RULE);
  });

  it("keeps the Anthropic rules inside the libraries", async () => {
    expect(await ruleIds("src/lib/rag/x.ts", `import Anthropic from "@anthropic-ai/sdk";\nexport const c = new Anthropic();\n`)).toContain(IMPORT_RULE);
    expect(await ruleIds("src/lib/rag/x.ts", `import { client } from "../llm/anthropic";\nexport const c = client;\n`)).toContain(IMPORT_RULE);
  });
});

// PR 10b: the model-entry helper goes around the budget, so only scripts may call it.
describe("retrieveModelInfo is for scripts only", { timeout: 60_000 }, () => {
  it.each([
    ["the match route", "src/app/api/match/route.ts", `import { retrieveModelInfo } from "@/lib/llm/budget";\nexport const r = retrieveModelInfo;\n`],
    ["the match page", "src/app/match/page.tsx", `import { retrieveModelInfo as r } from "@/lib/llm/budget";\nexport const x = r;\n`],
    ["a server module, relative", "src/lib/ui/server/x.ts", `import { retrieveModelInfo } from "../../llm/budget";\nexport const r = retrieveModelInfo;\n`],
    ["a library, through a namespace", "src/lib/llm/match/x.ts", `import * as budget from "../budget";\nexport const r = budget.retrieveModelInfo;\n`],
    ["a component", "src/components/x.tsx", `import { retrieveModelInfo } from "@/lib/llm/budget";\nexport const r = retrieveModelInfo;\n`],
  ])("refuses %s", async (_name, file, code) => {
    expect(await ruleIds(file, code)).toContain(SYNTAX_RULE);
  });

  it.each([
    ["the measurement script", "scripts/match-measure.ts", `import { retrieveModelInfo } from "../src/lib/llm/budget";\nexport const r = retrieveModelInfo;\n`],
    ["the budget re-exporting it", "src/lib/llm/budget.ts", `export { retrieveModelInfo } from "./anthropic";\n`],
  ])("allows %s", async (_name, file, code) => {
    expect(await ruleIds(file, code)).not.toContain(SYNTAX_RULE);
  });
});
