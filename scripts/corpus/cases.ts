// The awkward cases the corpus must contain on purpose (spec §20.3, PR 2b brief criterion 2), as
// predicates over the generated JSON. The corpus test asserts each finds enough jobs; NOTES.md lists
// the job ids each finds. Neither is typed by hand, so they can't drift from the files.

import { ashbyJobSchema, type AshbyJob } from "../../src/lib/ashby/schema";
import { normaliseJob, type NormalisedJob } from "../../src/lib/normalise/job";
import { CORPUS_DATE } from "./generate";

export interface CaseJob {
  slug: string;
  /** The job object exactly as in the file (before zod strips unknown keys). */
  raw: Record<string, unknown>;
  job: AshbyJob;
  n: NormalisedJob;
}

export interface CaseBoard {
  slug: string;
  jobs: CaseJob[];
}

export function caseBoards(files: Map<string, string>): CaseBoard[] {
  return [...files]
    .filter(([name]) => name.endsWith(".json"))
    .map(([name, text]) => {
      const slug = name.replace(/\.json$/, "");
      const raws = (JSON.parse(text) as { jobs: Record<string, unknown>[] }).jobs;
      return {
        slug,
        jobs: raws.map((raw) => {
          const job = ashbyJobSchema.parse(raw);
          return { slug, raw, job, n: normaliseJob(job, slug) };
        }),
      };
    });
}

const salaryComponents = (j: CaseJob) => (j.job.compensation?.summaryComponents ?? []).filter((c) => c.compensationType === "Salary");
const tierCurrencies = (j: CaseJob) => {
  const tiers = ((j.raw.compensation as { compensationTiers?: { components: { compensationType: string; currencyCode: string | null }[] }[] })?.compensationTiers ?? []);
  return new Set(tiers.flatMap((t) => t.components.filter((c) => c.compensationType === "Salary").map((c) => c.currencyCode)));
};
const html = (j: CaseJob) => j.job.descriptionHtml ?? "";
const BOLD_ONLY_LINE = /<p[^>]*>\s*<strong>[^<]{1,100}<\/strong>\s*<\/p>/;

export interface AwkwardCase {
  id: string;
  label: string;
  /** How many jobs (or boards) must match at least. */
  min: number;
  pick: (jobs: CaseJob[], boards: CaseBoard[]) => CaseJob[];
}

const where = (f: (j: CaseJob) => boolean) => (jobs: CaseJob[]) => jobs.filter(f);

/** Multi-location copies: groups of ≥ 2 jobs of one board with the same title and text. */
export function copyGroups(board: CaseBoard): CaseJob[][] {
  const groups = new Map<string, CaseJob[]>();
  for (const j of board.jobs) groups.set(j.n.row.dedupeKey, [...(groups.get(j.n.row.dedupeKey) ?? []), j]);
  return [...groups.values()].filter((g) => g.length > 1);
}

export const AWKWARD_CASES: readonly AwkwardCase[] = [
  // Pay
  { id: "no-comp", label: "No compensation published", min: 20, pick: where((j) => !(j.job.compensation?.summaryComponents ?? []).length) },
  {
    id: "pay-in-text-only",
    label: "Pay stated in the ad text but not in the structured fields (the salary filter can't see it)",
    min: 10,
    pick: where((j) => !salaryComponents(j).length && /(?:[$£€]|CA\$)\s?\d/.test(j.n.descriptionPlain)),
  },
  { id: "hourly", label: "Hourly pay", min: 3, pick: where((j) => salaryComponents(j).some((c) => c.interval === "1 HOUR")) },
  { id: "weekly", label: "Weekly pay", min: 2, pick: where((j) => salaryComponents(j).some((c) => c.interval === "1 WEEK")) },
  { id: "monthly", label: "Monthly pay", min: 1, pick: where((j) => salaryComponents(j).some((c) => c.interval === "1 MONTH")) },
  { id: "gbp", label: "GBP salary", min: 5, pick: where((j) => salaryComponents(j).some((c) => c.currencyCode === "GBP")) },
  { id: "usd", label: "USD salary", min: 5, pick: where((j) => salaryComponents(j).some((c) => c.currencyCode === "USD")) },
  { id: "gbp-and-usd", label: "One job with both a USD and a GBP pay band", min: 1, pick: where((j) => tierCurrencies(j).has("USD") && tierCurrencies(j).has("GBP")) },
  {
    id: "salary-plus-extras",
    label: "Salary with a bonus, equity or commission component beside it",
    min: 5,
    pick: where((j) => salaryComponents(j).length > 0 && (j.job.compensation?.summaryComponents ?? []).some((c) => c.compensationType !== "Salary")),
  },
  // Location and workplace
  {
    id: "remote-us-only",
    label: `"Remote" with a US address: remote means US-only`,
    min: 3,
    pick: where((j) => /^remote( \(us\))?$/i.test(j.job.location.trim()) && j.job.address?.postalAddress?.addressCountry === "United States"),
  },
  { id: "remote-eu", label: `"Remote - European Union"`, min: 2, pick: where((j) => j.job.location === "Remote - European Union") },
  { id: "worldwide", label: "Remote from anywhere (region Worldwide)", min: 3, pick: where((j) => j.n.row.regions.includes("Worldwide")) },
  {
    id: "secondary-multi-country",
    label: "Secondary locations in three or more countries",
    min: 1,
    pick: where((j) => new Set((j.job.secondaryLocations ?? []).map((s) => s.address?.postalAddress?.addressCountry)).size >= 3),
  },
  { id: "workplace-missing", label: "`workplaceType` key absent, `isRemote: true`", min: 1, pick: where((j) => !("workplaceType" in j.raw) && j.job.isRemote === true) },
  { id: "workplace-null-remote", label: "`workplaceType: null`, `isRemote: true`", min: 1, pick: where((j) => "workplaceType" in j.raw && j.job.workplaceType === null && j.job.isRemote === true) },
  { id: "hybrid-isremote", label: "`isRemote: true` on a Hybrid job", min: 5, pick: where((j) => j.job.workplaceType === "Hybrid" && j.job.isRemote === true) },
  { id: "workplace-unknown", label: "No workplace signal at all (normalised workplace null)", min: 10, pick: where((j) => j.job.isListed && j.n.row.workplace === null) },
  // Duplicates
  {
    id: "near-identical-company",
    label: "One company with ~30 near-identical ads (copy groups shown as one entry each)",
    min: 1,
    pick: (_jobs, boards) =>
      boards
        .filter((b) => b.jobs.length >= 30 && copyGroups(b).reduce((n, g) => n + g.length, 0) >= 20)
        .flatMap((b) => b.jobs),
  },
  {
    id: "near-copies",
    label: "Near-copies: same company and title, slightly different text",
    min: 3,
    pick: (jobs) => {
      const byTitle = new Map<string, CaseJob[]>();
      for (const j of jobs) byTitle.set(`${j.slug}|${j.job.title}`, [...(byTitle.get(`${j.slug}|${j.job.title}`) ?? []), j]);
      return [...byTitle.values()].filter((g) => new Set(g.map((j) => j.n.row.dedupeKey)).size > 1).flat();
    },
  },
  // Language
  { id: "not-english", label: "Not in English", min: 2, pick: where((j) => j.n.row.lang !== "en") },
  { id: "portuguese", label: "Portuguese", min: 1, pick: where((j) => j.n.row.lang === "pt") },
  // Markup
  { id: "bold-headings", label: "Section titles as bold-only lines, no <h*> tags", min: 10, pick: where((j) => BOLD_ONLY_LINE.test(html(j)) && !/<h\d/.test(html(j))) },
  { id: "h2-h3", label: "Real <h2>/<h3> headings", min: 20, pick: where((j) => /<h[23]>/.test(html(j))) },
  { id: "nested-lists", label: "Nested lists", min: 5, pick: where((j) => /<li>(?:(?!<\/li>).)*<[uo]l/s.test(html(j))) },
  { id: "no-headings", label: "No headings at all (no <h*>, no bold-only line)", min: 1, pick: where((j) => !/<h\d/.test(html(j)) && !BOLD_ONLY_LINE.test(html(j))) },
  { id: "very-long", label: "Very long (20,000+ plain characters)", min: 1, pick: where((j) => j.n.descriptionPlain.length >= 20_000) },
  { id: "typed-bullets", label: `Lists typed as "• " lines inside a paragraph`, min: 5, pick: where((j) => /<p>• /.test(html(j))) },
  // Board and listing state
  { id: "empty-board", label: "A board with 0 jobs (shown as the board slug)", min: 1, pick: (_jobs, boards) => boards.filter((b) => !b.jobs.length).map((b) => ({ slug: b.slug }) as CaseJob) },
  { id: "unlisted", label: "Unlisted job (`isListed: false`)", min: 1, pick: where((j) => !j.job.isListed) },
  {
    id: "old",
    label: "Published more than 180 days before the corpus date",
    min: 10,
    pick: where((j) => Date.parse(CORPUS_DATE) - Date.parse(j.job.publishedAt ?? "") > 180 * 86_400_000),
  },
];
