// The home page's "Try one" examples (handoff 3.14). PR 7; moved out of src/app/page.tsx in PR 9b
// so the replay recordings can be made for exactly these sentences (scripts/parse-measure.ts) and a
// test can check each has one (src/lib/ui/server/read-sentence-replay.test.ts). Pure, no server imports.

import { EMPTY_FILTERS, type AddressFilters } from "./address";

export const HOME_EXAMPLES: readonly { q: string; hint: string; filters: AddressFilters }[] = [
  {
    q: "backend engineer, Python",
    hint: "with 4 filters",
    filters: { ...EMPTY_FILTERS, workplace: ["remote"], regions: ["EU"], salaryMinEur: 100_000, functions: ["engineering"] },
  },
  { q: "making video games accessible to blind players", hint: "by meaning", filters: EMPTY_FILTERS },
  { q: "OCaml", hint: "exact word", filters: EMPTY_FILTERS },
  { q: "delivery driver, cargo bike", hint: "copies collapse", filters: EMPTY_FILTERS },
];
