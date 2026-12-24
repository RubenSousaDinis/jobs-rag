// Synthetic Ashby boards for the crawl tests, and a fake Ashby that serves them. PR 3.
// Every company, title and sentence here is invented (spec §20.6).

import { createHash } from "node:crypto";
import type { Clock } from "../../ashby/client";
import { HOSTED_PAGE_ORIGIN } from "../../ashby/hosted-page";
import { EMBEDDING_DIMENSIONS } from "../../embedding-config";
import type { Embedder } from "../crawl";
import { fileEtag, slugFromBoardUrl } from "../file-fetch";

export const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12, "0")}`;

export interface Sections {
  about: string;
  work: string;
  needs: string;
}

export const DEFAULT_SECTIONS: Sections = {
  about: "Acme builds tidy tools for invented gardeners. The team is small and writes everything down.",
  work: "You will design storage for seed catalogues, review pull requests, and keep the nightly import fast.",
  needs: "Several years with a typed language. Comfort with Postgres. Care for clear written notes.",
};

/** Three headed sections: with the facts chunk, four chunks per job. */
export function descriptionHtml(s: Sections = DEFAULT_SECTIONS): string {
  return `<h2>About us</h2><p>${s.about}</p><h2>What you will do</h2><p>${s.work}</p><h2>What you bring</h2><p>${s.needs}</p>`;
}

export interface JobInput {
  id: string;
  company?: string;
  title?: string;
  department?: string | null;
  location?: string;
  country?: string;
  workplaceType?: string;
  publishedAt?: string;
  isListed?: boolean;
  sections?: Sections;
  employmentType?: string;
}

export function job(input: JobInput): Record<string, unknown> {
  const company = input.company ?? "acme";
  const sections = input.sections ?? DEFAULT_SECTIONS;
  return {
    id: input.id,
    title: input.title ?? "Backend Engineer",
    department: input.department === undefined ? "Engineering" : input.department,
    team: null,
    employmentType: input.employmentType ?? "FullTime",
    location: input.location ?? "Lisbon, Portugal",
    secondaryLocations: [],
    address: { postalAddress: { addressCountry: input.country ?? "Portugal" } },
    isRemote: false,
    workplaceType: input.workplaceType ?? "OnSite",
    publishedAt: input.publishedAt ?? "2026-12-01T09:00:00.000Z",
    isListed: input.isListed ?? true,
    jobUrl: `https://jobs.ashbyhq.com/${company}/${input.id}`,
    applyUrl: `https://jobs.ashbyhq.com/${company}/${input.id}/application`,
    descriptionHtml: descriptionHtml(sections),
    descriptionPlain: `${sections.about}\n${sections.work}\n${sections.needs}`,
    compensation: null,
  };
}

export const board = (jobs: Record<string, unknown>[]) => ({ apiVersion: "1", jobs });

/** `n` plain jobs on one board, ids from `start`: ballast so a test's deletions stay under 20%. */
export function jobsFor(company: string, start: number, n: number): Record<string, unknown>[] {
  return Array.from({ length: n }, (_, i) =>
    job({ id: uuid(start + i), company, title: `Gardener ${i + 1}`, sections: { ...DEFAULT_SECTIONS, about: `Opening ${start + i}.` } }),
  );
}

/**
 * A fake Ashby. Each slug maps to a board body or an HTTP status. Bodies get an ETag from their
 * JSON, so an unchanged board answers 304 to its ETag, as Ashby does. Unknown slugs are 404.
 *
 * Hosted pages (PR 11f) are separate: every one is 200 unless `pages` says otherwise, and requests
 * to them are recorded in `pageCalls`, never in `calls`.
 */
export class FakeAshby {
  readonly boards = new Map<string, object | number>();
  readonly calls: string[] = [];
  readonly pages = new Map<string, number | "timeout">();
  readonly pageCalls: string[] = [];
  latencyMs = 0;
  inFlight = 0;
  maxInFlight = 0;
  starts: number[] = [];

  constructor(private readonly clock?: Clock) {}

  readonly fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const hosted = url.origin === HOSTED_PAGE_ORIGIN;
    const slug = hosted ? decodeURIComponent(url.pathname.slice(1)) : (slugFromBoardUrl(url.href) ?? "");
    (hosted ? this.pageCalls : this.calls).push(hosted ? `${init?.method ?? "GET"} ${slug}` : slug);
    this.inFlight++;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    if (this.clock) this.starts.push(this.clock.now());
    try {
      if (this.clock && this.latencyMs > 0) await this.clock.sleep(this.latencyMs);
      if (hosted) {
        const page = this.pages.get(slug) ?? 200;
        if (page === "timeout") throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
        return new Response(null, { status: page });
      }
      const b = this.boards.get(slug);
      if (b === undefined) return new Response("Not Found", { status: 404 });
      if (typeof b === "number") return new Response(b === 304 ? null : "", { status: b });
      const body = JSON.stringify(b);
      const etag = fileEtag(body);
      if (new Headers(init?.headers).get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag } });
      return new Response(body, { status: 200, headers: { etag } });
    } finally {
      this.inFlight--;
    }
  };
}

/** A clock whose sleeps return at once and only move `now`: backoffs and pacing cost no time. */
export function instantClock(): Clock {
  let now = Date.UTC(2026, 11, 12);
  return { now: () => now, sleep: async (ms) => void (now += ms) };
}

/** A deterministic fake embedder: the vector is derived from the input's sha256. */
export function fakeEmbedder(): Embedder & { calls: string[][] } {
  const calls: string[][] = [];
  const fn = async (inputs: string[]) => {
    calls.push(inputs);
    return {
      embeddings: inputs.map((text) => {
        const digest = createHash("sha256").update(text).digest();
        return Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => ((digest[i % digest.length] ?? 0) + 1) / 256);
      }),
      tokens: inputs.reduce((sum, t) => sum + Math.ceil(t.length / 4), 0),
    };
  };
  return Object.assign(fn, { calls });
}
