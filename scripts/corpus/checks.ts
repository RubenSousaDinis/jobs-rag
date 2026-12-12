// Rules the corpus must keep, as one function the test and `build.ts --report` both call. PR 2b.
//
// Returns problems as strings instead of throwing, so a writer working on one company sees every
// problem at once, and the test can print them all.

import { parseBoard } from "../../src/lib/ashby/schema";
import { normaliseJob, type NormalisedJob } from "../../src/lib/normalise/job";
import { expandCompany, jobJson, type ExpandedJob } from "./generate";
import { NEEDLES } from "./needles";
import { parseMarkdown } from "./render";
import type { CompanySpec } from "./types";

export interface CorpusJob {
  ref: string;
  expanded: ExpandedJob;
  normalised: NormalisedJob;
  text: string;
}

export function corpusJobs(companies: readonly CompanySpec[]): CorpusJob[] {
  const out: CorpusJob[] = [];
  for (const company of companies) {
    for (const expanded of expandCompany(company)) {
      const parsed = parseBoard({ apiVersion: "1", jobs: [jobJson(expanded)] });
      if (!parsed.ok || parsed.jobs.length !== 1) throw new Error(`${company.slug}/${expanded.key} fails the schema`);
      const normalised = normaliseJob(parsed.jobs[0]!, company.slug);
      out.push({
        ref: `${company.slug}/${expanded.key}`,
        expanded,
        normalised,
        text: `${parsed.jobs[0]!.title}\n${normalised.descriptionPlain}`,
      });
    }
  }
  return out;
}

// Real companies, products and platforms the ads must not name (spec §20.6: fictional and safe).
// Languages, open-source projects, open standards, laws and public regulators are fine.
export const REAL_NAMES =
  /\b(AWS|Amazon|Google|GCP|Microsoft|Azure|Apple|Salesforce|HubSpot|Figma|Snowflake|Looker|Tableau|Slack|Notion|Jira|Atlassian|Zendesk|Intercom|Workday|Stripe|Shopify|LinkedIn|Glassdoor|Ashby|Greenhouse|Deel|Gusto|Uber|Meta|Facebook|Instagram|TikTok|Twitter|YouTube|OpenAI|Anthropic|Claude|ChatGPT|GitHub|GitLab|Datadog|Vercel|Netflix|Spotify|Airbnb|Tesla|Tesco|Walmart|Unity|Unreal|Steam|Nintendo|PlayStation|Xbox|Epic|Oracle|SAP|IBM|Zoom|Miro|Canva|Adobe|Photoshop|Excel|Gong|Outreach|Marketo|Okta|Vanta|Drata|Docusign|Ironclad|Epic Systems|Cerner|Peloton|Ocado|Instacart|Deliveroo|Revolut|Monzo|Wise|Xero|QuickBooks|Sage)\b/;

/** Normalised paragraph or list-item text of a markdown body, long enough to be a real sentence. */
function sentences(md: string): string[] {
  const out: string[] = [];
  const walkItems = (items: { text: string; children: { text: string; children: never[] }[] }[]) => {
    for (const it of items) {
      out.push(it.text);
      walkItems(it.children as never);
    }
  };
  for (const b of parseMarkdown(md)) {
    if (b.kind === "para") out.push(b.text);
    if (b.kind === "list") walkItems(b.items as never);
  }
  return out.map((s) => s.toLowerCase().replace(/\s+/g, " ").trim()).filter((s) => s.length >= 40);
}

export function checkCorpus(companies: readonly CompanySpec[], onlySlug?: string): string[] {
  const problems: string[] = [];
  const jobs = corpusJobs(companies);
  const byRef = new Map(jobs.map((j) => [j.ref, j]));
  const mine = (ref: string) => !onlySlug || ref.startsWith(`${onlySlug}/`);

  // Keys unique per company (ids derive from them).
  const seen = new Set<string>();
  for (const j of jobs) {
    if (seen.has(j.ref)) problems.push(`${j.ref}: duplicate key`);
    seen.add(j.ref);
  }

  for (const j of jobs) {
    if (!mine(j.ref)) continue;
    const real = REAL_NAMES.exec(j.text);
    if (real) problems.push(`${j.ref}: names a real company or product: "${real[0]}"`);
    for (const m of j.expanded.markdown.matchAll(/\]\((https?:\/\/[^)]+)\)/g)) {
      if (!/^https:\/\/([a-z0-9-]+\.)*example\.com(\/|$)/.test(m[1]!)) problems.push(`${j.ref}: link outside example.com: ${m[1]}`);
    }
  }

  // Apart from the shared about and benefits sections, no sentence may appear in two ads, except
  // in multi-location copies of one ad.
  const owner = new Map<string, string>();
  for (const j of jobs) {
    const company = j.expanded.company;
    const shared = new Set([...sentences(company.about ?? ""), ...sentences(company.benefits ?? "")]);
    const group = `${company.slug}/${j.expanded.copyOf ?? j.expanded.key}`;
    for (const s of new Set(sentences(j.expanded.markdown))) {
      if (shared.has(s)) continue;
      const prev = owner.get(s);
      if (prev && prev !== group && (mine(prev) || mine(j.ref))) problems.push(`${j.ref}: repeats a sentence from ${prev}: "${s.slice(0, 70)}…"`);
      if (!prev) owner.set(s, group);
    }
  }

  for (const n of NEEDLES) {
    const answers = new Set(n.answers);
    if (onlySlug && !n.answers.some(mine) && n.group !== "exact-term" && n.group !== "filter") continue;
    for (const ref of n.answers) {
      if (!mine(ref)) continue;
      if (!byRef.has(ref)) problems.push(`${n.id}: answer ${ref} does not exist`);
    }
    if (n.term) {
      for (const j of jobs) {
        const hit = n.term.test(j.text);
        if (answers.has(j.ref) && !hit && mine(j.ref)) problems.push(`${n.id}: answer ${j.ref} lacks ${n.term}`);
        if (!answers.has(j.ref) && hit && mine(j.ref)) problems.push(`${n.id}: ${j.ref} contains ${n.term}, reserved for ${n.answers.join(", ")}`);
      }
    }
    if (n.avoid) {
      for (const ref of n.answers) {
        const j = byRef.get(ref);
        const m = j && n.avoid.exec(j.text);
        if (m && mine(ref)) problems.push(`${n.id}: answer ${ref} uses "${m[0]}", which a by-meaning answer must avoid`);
      }
    }
    if (n.filter) {
      for (const j of jobs) {
        if (!j.normalised.isListed) continue;
        const hit = n.filter(j.normalised.row);
        if (answers.has(j.ref) && !hit && mine(j.ref)) problems.push(`${n.id}: answer ${j.ref} fails the filter`);
        if (!answers.has(j.ref) && hit && mine(j.ref)) problems.push(`${n.id}: ${j.ref} passes the filter but is not an answer`);
      }
    }
    for (const re of n.mention ?? []) {
      for (const ref of n.answers) {
        const j = byRef.get(ref);
        if (j && mine(ref) && !re.test(j.text)) problems.push(`${n.id}: answer ${ref} does not mention ${re}`);
      }
    }
  }
  return problems;
}
