// Six searches with a country or region filter, for `pnpm search:bench --live` (PR 5l, issue #130:
// do the location filters read the TOAST-stored rows one by one on the server?). Two of them are
// CV-length, because #121's slow text side and #130's filters meet in a CV match with a country.
//
// Written for this repo from scratch: no real CV, no text from any ad. For latency only, never quality.

import type { SearchRequestInput } from "../src/lib/rag/filters";

type Filters = NonNullable<SearchRequestInput["filters"]>;

export interface GeoBenchQuery {
  id: string;
  query: string;
  filters: Filters;
}

export const GEO_BENCH_QUERIES: readonly GeoBenchQuery[] = [
  { id: "G1", query: "backend engineer", filters: { countries: ["PT"] } },
  { id: "G2", query: "software engineer", filters: { workplace: ["remote"], regions: ["Europe"] } },
  { id: "G3", query: "data scientist python", filters: { countries: ["DE"] } },
  { id: "G4", query: "product manager", filters: { regions: ["UK"] } },
  {
    id: "G5",
    query: "Backend engineer Java Spring PostgreSQL microservices for logistics, delivery tracking and warehouse platforms",
    filters: { countries: ["ES", "PT"] },
  },
  {
    id: "G6",
    query: "Customer support lead for a developer tools company, building help centre content, escalations and support tooling",
    filters: { workplace: ["remote"], regions: ["EU"] },
  },
];
