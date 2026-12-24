// vitest settings for the tests that read the built app over HTTP (src/test/built). PR 7h.
//
// Apart from `pnpm test` because they need a `pnpm build` first: CI runs them right after it.

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/test/built/**/*.built.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
