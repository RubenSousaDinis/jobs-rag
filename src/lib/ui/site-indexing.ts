// Whether search engines may index the site's own pages (plan PR 13, PRD 007). PR 13a.
//
// Off until launch day: Rúben sets SITE_INDEXABLE=1 in Vercel's Production environment and
// redeploys (deploy/README.md, section 7). It is read where metadata is rendered, so the static
// pages (/about, /eval) take it at build time: changing it without a new deployment changes nothing.
//
// The flag only opens the layout's default, which home, /eval and /about inherit. Results pages
// (/search, /match and every state address on them) set ROBOTS_CLOSED themselves and stay closed
// whatever the flag says: a result is a visitor's query, not a page of ours.

// Nothing imported from Next.js: no file under src/lib/ may import it (src/service/image.test.ts).
// The shape is the part of Next's `Metadata["robots"]` we use, so layout and pages take it as it is.
type Env = Record<string, string | undefined>;
export type Robots = { readonly index: boolean; readonly follow: boolean };

export const SITE_INDEXABLE_ENV = "SITE_INDEXABLE";

export const ROBOTS_CLOSED = { index: false, follow: false } as const satisfies Robots;
export const ROBOTS_OPEN = { index: true, follow: true } as const satisfies Robots;

/** True only for the exact value "1": anything else, including unset, keeps today's noindex. */
export function siteIndexable(env: Env): boolean {
  return env[SITE_INDEXABLE_ENV]?.trim() === "1";
}

/** The layout's robots, which every page without its own inherits. */
export function siteRobots(env: Env): Robots {
  return siteIndexable(env) ? ROBOTS_OPEN : ROBOTS_CLOSED;
}
