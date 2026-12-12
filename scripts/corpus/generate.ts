// Company specs → the exact board-endpoint response bodies in fixtures/corpus/. PR 2b.
//
// Deterministic: no clock, no Math.random. Job ids are sha256 of (slug, key), so adding or
// reordering jobs never changes another job's id, and NOTES.md can name ids that stay put.
// Publication dates are a fixed number of days before CORPUS_DATE, drawn from the real sample's
// age distribution by a hash of the id (spec §13: median 58 days, 33% ≤ 30, 12% > 180).

import { createHash } from "node:crypto";
import { htmlToPlain, renderHtml } from "./render";
import type { CompanySpec, CompensationSpec, Currency, Interval, JobSpec, PayTier, Place, Section, Style } from "./types";

/** The day the corpus pretends to have been fetched. Ages and "posted N days ago" count from here. */
export const CORPUS_DATE = "2026-12-10T00:00:00.000Z";

/** Where fixture links point: never a real job board. */
export const JOB_HOST = "https://jobs.example.com";

const ID_NAMESPACE = "jobs-rag synthetic corpus v1";

function sha256(s: string): Buffer {
  return createHash("sha256").update(s).digest();
}

/** A UUID (version 4 layout) derived from the parts. Same parts, same id, on every machine. */
export function derivedUuid(...parts: string[]): string {
  const b = Buffer.from(sha256([ID_NAMESPACE, ...parts].join("\u0000")).subarray(0, 16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** A number in [0, 1) from the parts: the generator's only source of "randomness". */
export function unit(...parts: string[]): number {
  return sha256(["unit", ...parts].join("\u0000")).readUInt32BE(0) / 2 ** 32;
}

// Piecewise-linear quantiles of the real sample's age in days (spec §13).
const AGE_QUANTILES: readonly [number, number][] = [
  [0, 0],
  [0.33, 30],
  [0.5, 58],
  [0.88, 180],
  [1, 420],
];

export function ageFromUnit(u: number): number {
  for (let i = 1; i < AGE_QUANTILES.length; i++) {
    const [u1, d1] = AGE_QUANTILES[i]!;
    const [u0, d0] = AGE_QUANTILES[i - 1]!;
    if (u <= u1) return d0 + ((u - u0) / (u1 - u0)) * (d1 - d0);
  }
  return AGE_QUANTILES.at(-1)![1];
}

/** `2026-07-15T22:34:28.807+00:00`, the format the API uses. */
export function publishedAt(id: string, ageDays: number | undefined): string {
  const days = ageDays ?? ageFromUnit(unit("age", id));
  // Whole days back, then a time of day from the hash: ads are published at any hour.
  const ms = Date.parse(CORPUS_DATE) - Math.floor(days) * 86_400_000 - Math.floor(unit("time", id) * 86_400_000);
  return new Date(ms).toISOString().replace("Z", "+00:00");
}

// ---- compensation, in the shape and summary format of the API ----

const SYMBOL: Record<Currency, string> = { USD: "$", GBP: "£", EUR: "€", CAD: "CA$" };
const PER: Record<Interval, string> = { "1 YEAR": "", "1 MONTH": " per month", "1 WEEK": " per week", "1 HOUR": " per hour" };

export function money(value: number, currency: Currency): string {
  const sym = SYMBOL[currency];
  if (value >= 10_000) {
    const k = Math.round(value / 100) / 10;
    return `${sym}${Number.isInteger(k) ? k : k.toFixed(1)}K`;
  }
  // Not toLocaleString: the output is committed, and must not depend on the machine's ICU data.
  const [int, frac] = String(Math.round(value * 100) / 100).split(".");
  return `${sym}${int!.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${frac ? `.${frac.padEnd(2, "0")}` : ""}`;
}

function tierSalarySummary(t: PayTier): string {
  const range = `${money(t.min, t.currency)} – ${money(t.max, t.currency)}${PER[t.interval ?? "1 YEAR"]}`;
  return t.ote ? `OTE ${range}` : range;
}

const EXTRAS = [
  ["equity", "Offers Equity", "EquityPercentage", "NONE"],
  ["bonus", "Offers Bonus", "Bonus", "1 YEAR"],
  ["commission", "Offers Commission", "Commission", "1 YEAR"],
] as const;

export function buildCompensation(jobId: string, spec: CompensationSpec | undefined) {
  if (!spec) {
    return { compensationTierSummary: null, scrapeableCompensationSalarySummary: null, compensationTiers: [], summaryComponents: [] };
  }
  const tiers = spec.tiers ?? [];
  const extras = EXTRAS.filter(([flag]) => spec[flag]);
  const extraText = extras.map(([, label]) => ` • ${label}`).join("");
  const firstCurrency = tiers[0]?.currency;
  const sameCurrency = tiers.filter((t) => t.currency === firstCurrency);

  const extraComponents = (currency: Currency | null) =>
    extras.map(([, , type, interval]) => ({
      compensationType: type,
      interval,
      currencyCode: type === "EquityPercentage" ? null : currency,
      minValue: null,
      maxValue: null,
    }));

  let summary: string | null = null;
  let scrapeable: string | null = null;
  const summaryComponents: Record<string, unknown>[] = [];
  if (sameCurrency.length && firstCurrency) {
    const min = Math.min(...sameCurrency.map((t) => t.min));
    const max = Math.max(...sameCurrency.map((t) => t.max));
    const interval = tiers[0]!.interval ?? "1 YEAR";
    const overall: PayTier = { title: "", currency: firstCurrency, min, max, interval, ote: tiers[0]!.ote };
    summary = `${tierSalarySummary(overall)}${extraText}${tiers.length > 1 ? " • Multiple Ranges" : ""}`;
    scrapeable = `${money(min, firstCurrency)} - ${money(max, firstCurrency)}${PER[interval]}`;
    summaryComponents.push({ compensationType: "Salary", interval, currencyCode: firstCurrency, minValue: min, maxValue: max });
    summaryComponents.push(...extraComponents(firstCurrency));
  } else if (extras.length) {
    summary = extras.map(([, label]) => label).join(" • ");
    summaryComponents.push(...extraComponents(null));
  }

  const compensationTiers = tiers.map((t, i) => {
    const salary = {
      id: derivedUuid(jobId, "tier", String(i), "salary"),
      summary: tierSalarySummary(t),
      compensationType: "Salary",
      interval: t.interval ?? "1 YEAR",
      currencyCode: t.currency,
      minValue: t.min,
      maxValue: t.max,
    };
    const rest = extras.map(([, label, type, interval], j) => ({
      id: derivedUuid(jobId, "tier", String(i), "extra", String(j)),
      summary: label,
      compensationType: type,
      interval,
      currencyCode: type === "EquityPercentage" ? null : t.currency,
      minValue: null,
      maxValue: null,
    }));
    return {
      id: derivedUuid(jobId, "tier", String(i)),
      tierSummary: `${tierSalarySummary(t)}${extraText}`,
      title: t.title,
      additionalInformation: null,
      components: [salary, ...rest],
    };
  });

  return { compensationTierSummary: summary, scrapeableCompensationSalarySummary: scrapeable, compensationTiers, summaryComponents };
}

// ---- jobs and boards ----

const DEFAULT_LAYOUT: Section[] = ["about", "role", "benefits"];

function address(place: Omit<Place, "location"> | undefined) {
  if (!place) return null;
  return {
    postalAddress: {
      addressRegion: place.region ?? "",
      addressCountry: place.country ?? "",
      addressLocality: place.locality ?? "",
    },
  };
}

/** One job as it appears in the corpus: the spec after copies are expanded. */
export interface ExpandedJob {
  company: CompanySpec;
  spec: JobSpec;
  key: string;
  id: string;
  location: string;
  address: Omit<Place, "location"> | undefined;
  secondaryLocations: Place[];
  ageDays: number | undefined;
  compensation: CompensationSpec | undefined;
  markdown: string;
  /** The key of the job this is a copy of, for copies. */
  copyOf: string | null;
}

export function jobMarkdown(company: CompanySpec, job: JobSpec, body: string): string {
  const parts = (job.layout ?? company.layout ?? DEFAULT_LAYOUT).map((s) =>
    s === "role" ? body : s === "about" ? (company.about ?? "") : (company.benefits ?? ""),
  );
  return parts.filter((p) => p.trim()).join("\n\n");
}

export function expandCompany(company: CompanySpec): ExpandedJob[] {
  const out: ExpandedJob[] = [];
  for (const spec of company.jobs) {
    out.push({
      company,
      spec,
      key: spec.key,
      id: derivedUuid(company.slug, spec.key),
      location: spec.location,
      address: spec.address,
      secondaryLocations: spec.secondaryLocations ?? [],
      ageDays: spec.ageDays,
      compensation: spec.compensation,
      markdown: jobMarkdown(company, spec, spec.body),
      copyOf: null,
    });
    for (const copy of spec.copies ?? []) {
      let body = spec.body;
      for (const { find, replace } of copy.edits ?? []) {
        if (!body.includes(find)) throw new Error(`${company.slug}/${copy.key}: edit target not found: ${find}`);
        body = body.replace(find, replace);
      }
      out.push({
        company,
        spec,
        key: copy.key,
        id: derivedUuid(company.slug, copy.key),
        location: copy.location,
        address: copy.address,
        secondaryLocations: copy.secondaryLocations ?? [],
        ageDays: copy.ageDays,
        compensation: copy.compensation ?? spec.compensation,
        markdown: jobMarkdown(company, spec, body),
        copyOf: spec.key,
      });
    }
  }
  return out;
}

export function jobJson(job: ExpandedJob): Record<string, unknown> {
  const { company, spec, id } = job;
  const style: Style = { ...company.style, ...spec.style };
  const descriptionHtml = renderHtml(job.markdown, style);
  const url = `${JOB_HOST}/${company.urlSegment}/${id}`;
  // Key order as the API sends it.
  const out: Record<string, unknown> = {
    id,
    title: spec.title,
    department: spec.department,
    team: spec.team,
    employmentType: spec.employmentType ?? "FullTime",
    location: job.location,
    shouldDisplayCompensationOnJobPostings: job.compensation?.tiers?.length ? true : false,
    secondaryLocations: job.secondaryLocations.map((s) => ({ location: s.location, address: address(s) })),
    publishedAt: publishedAt(id, job.ageDays),
    isListed: spec.isListed ?? true,
    isRemote: spec.isRemote,
    workplaceType: spec.workplaceType === "omit" ? undefined : spec.workplaceType,
    address: address(job.address),
    jobUrl: url,
    applyUrl: `${url}/application`,
    descriptionHtml,
    descriptionPlain: htmlToPlain(descriptionHtml),
    compensation: buildCompensation(id, job.compensation),
  };
  if (spec.workplaceType === "omit") delete out.workplaceType;
  return out;
}

export function boardJson(company: CompanySpec): { apiVersion: string; jobs: Record<string, unknown>[] } {
  return { apiVersion: "1", jobs: expandCompany(company).map(jobJson) };
}

/** Every corpus file, by file name, exactly as committed. */
export function generateCorpus(companies: readonly CompanySpec[]): Map<string, string> {
  const files = new Map<string, string>();
  for (const company of [...companies].sort((a, b) => a.slug.localeCompare(b.slug))) {
    if (files.has(`${company.slug}.json`)) throw new Error(`duplicate slug ${company.slug}`);
    files.set(`${company.slug}.json`, `${JSON.stringify(boardJson(company), null, 2)}\n`);
  }
  return files;
}
