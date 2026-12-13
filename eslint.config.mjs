// eslint flat config: Next's core-web-vitals and TypeScript rules. PR 1.

import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// PR 8: every Anthropic call goes through the budget (src/lib/llm/budget.ts). Only
// src/lib/llm/anthropic.ts may load the SDK, and only budget.ts may load that file. Type-only
// imports stay allowed everywhere: a type can't send a request. eslint.test.ts proves the rule fires.
const SDK = "@anthropic-ai/sdk";
const SDK_MESSAGE = "Call Claude through callClaude() in src/lib/llm/budget.ts, which enforces the spend caps.";
const sdkPaths = [{ name: SDK, message: SDK_MESSAGE, allowTypeImports: true }];
const sdkPatterns = [{ group: [`${SDK}/*`], message: SDK_MESSAGE, allowTypeImports: true }];
const clientPattern = {
  regex: "(^|/)llm/anthropic$|^\\./anthropic$",
  message: "Only src/lib/llm/budget.ts may use the Anthropic client.",
  allowTypeImports: true,
};
const dynamicSdk = [
  {
    selector: `ImportExpression[source.value=/^@anthropic-ai\\u002Fsdk/]`,
    message: SDK_MESSAGE,
  },
  {
    selector: `CallExpression[callee.name='require'][arguments.0.value=/^@anthropic-ai\\u002Fsdk/]`,
    message: SDK_MESSAGE,
  },
];

// PR 10a, review round 1: the libraries under src/lib/llm, src/lib/rag and src/lib/search run in
// scripts (the eval, 10b's real runs and replay) as well as in Next, and src/lib/ui is server-only
// page code. So they never import from it, not even types: the dependency points the other way.
// src/lib/llm/eslint.test.ts proves the rule fires.
const LIB_FILES = ["src/lib/llm/**", "src/lib/rag/**", "src/lib/search/**"];
const uiPattern = {
  regex: "(^|/)ui(/|$)",
  message: "src/lib/llm, src/lib/rag and src/lib/search must not import from src/lib/ui (it is server-only page code).",
};

// PR 7: the search pages show employers' text and visitors' queries; React escapes it as long as
// nothing bypasses it. No raw HTML under src/app or src/components (handoff section 1).
// src/components/no-raw-html.test.ts proves the rule fires.
const rawHtml = [
  {
    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
    message: "No raw HTML on the pages: untrusted text renders as React text (handoff section 1).",
  },
  {
    selector: "Property[key.name='dangerouslySetInnerHTML']",
    message: "No raw HTML on the pages: untrusted text renders as React text (handoff section 1).",
  },
];

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "no-restricted-imports": "off",
      "@typescript-eslint/no-restricted-imports": ["error", { paths: sdkPaths, patterns: [...sdkPatterns, clientPattern] }],
      "no-restricted-syntax": ["error", ...dynamicSdk],
    },
  },
  // A later block replaces the rule's options, so each block below repeats what it keeps.
  {
    files: LIB_FILES,
    rules: {
      "@typescript-eslint/no-restricted-imports": ["error", { paths: sdkPaths, patterns: [...sdkPatterns, clientPattern, uiPattern] }],
    },
  },
  {
    files: ["src/lib/llm/anthropic.ts"],
    rules: {
      "@typescript-eslint/no-restricted-imports": ["error", { patterns: [clientPattern, uiPattern] }],
      "no-restricted-syntax": "off",
    },
  },
  {
    files: ["src/lib/llm/budget.ts"],
    rules: {
      "@typescript-eslint/no-restricted-imports": ["error", { paths: sdkPaths, patterns: [...sdkPatterns, uiPattern] }],
    },
  },
  {
    files: ["src/app/**", "src/components/**"],
    rules: {
      "no-restricted-syntax": ["error", ...dynamicSdk, ...rawHtml],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "coverage/**", "next-env.d.ts", "drizzle/meta/**"]),
]);
