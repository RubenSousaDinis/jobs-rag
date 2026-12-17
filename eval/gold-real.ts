// The real gold set: 31 queries over the frozen snapshot (eval/snapshot.ts), in the four groups of
// spec §10. PR 6b; lesson 06b. The right answers are not here: they are labelled by pooling
// (`pnpm eval:pool`, then the labelling page) and live in eval/gold-real-labels.json.
//
// How these queries were written: from spec §10 and the plan's common-word note (docs/plan.md,
// "The common-word rule does not fit job titles"), before any search was run on the snapshot and
// without reading its ads. The only things known about the corpus were that it is the pilot (200
// Ashby boards, mostly tech companies) and two board names seen while checking the URL format of
// the manifest ("pleo" and "aven"); E04 uses one of them because spec §10 asks for a company-name
// query. Four queries (E08–E11, `source: "ceo"`) were written by Rúben, the product's first real user,
// and added as he typed them; three of the engineer's weakest (two by-meaning queries close to
// others, and "data engineer remote", which his four cover) were dropped for them before any search.
// Some queries will turn out to have few or no right answers in this corpus. That is a
// finding, not a reason to change them: a query with no relevant job is reported and left out of
// the scores, never rewritten.
//
// Each query carries `intent`: what a person typing it wants, written before labelling, so the
// labeller judges every candidate against the same sentence (grades: 2 = they would want to apply,
// or it is exactly the thing asked; 1 = related, worth a look; 0 = not what they asked).
//
// Rule carried from vagas: this file does not change after a result has been seen. A changed gold set
// gets a new version (the sha256 of this file and the labels, eval/labels.ts) and starts a new
// series of rows.

import type { SearchRequestInput } from "../src/lib/rag/filters";
import type { GoldGroup } from "./gold-fixture";

export interface RealGoldQuery {
  /** Stable id: the group's letter and a number. */
  id: string;
  group: GoldGroup;
  /** Exactly what is sent as the search query. */
  query: string;
  /** Filter-heavy queries only: the structured filters `search()` takes. */
  filters?: SearchRequestInput["filters"];
  /** What counts as a right answer, in one or two sentences, written before labelling. */
  intent: string;
  /**
   * Who wrote the query. Absent: the AI engineer, from the spec. "ceo": Rúben, the product's first
   * real user, typed as he would search; kept exactly as written (capitals included).
   */
  source?: "ceo";
}

export const GOLD_REAL: readonly RealGoldQuery[] = [
  // ---- by meaning (8): what the job does, in words an ad may not use ----
  {
    id: "M01",
    group: "meaning",
    query: "help small businesses get paid faster",
    intent: "Roles building or selling invoicing, payments, lending or cash-flow products for small businesses. 1: payments or fintech work not aimed at small businesses.",
  },
  {
    id: "M02",
    group: "meaning",
    query: "keep AI models from saying harmful or dangerous things",
    intent: "AI safety, alignment, red-teaming, trust and safety for model outputs. 1: ML evaluation or policy work that touches safety only in part.",
  },
  {
    id: "M03",
    group: "meaning",
    query: "teach computers to read doctors' notes and medical records",
    intent: "Clinical NLP, healthcare data extraction, ML on electronic health records. 1: healthcare data roles without the language part.",
  },
  {
    id: "M04",
    group: "meaning",
    query: "stop criminals from opening fake accounts and stealing money",
    intent: "Fraud, risk, identity verification, KYC or AML roles. 1: general security or compliance roles that mention fraud.",
  },
  {
    id: "M05",
    group: "meaning",
    query: "help scientists discover new medicines faster",
    intent: "Drug discovery, computational biology or chemistry, lab automation for pharma. 1: other life-science research tooling.",
  },
  {
    id: "M06",
    group: "meaning",
    query: "make electricity cleaner and cut carbon emissions",
    intent: "Energy, grid, climate or carbon-accounting work. 1: sustainability roles at companies whose product is not about it.",
  },
  {
    id: "M07",
    group: "meaning",
    query: "build the tools other programmers use every day",
    intent: "Developer tools, developer platforms, SDKs, IDEs, CI or internal platform engineering. 1: developer relations or product roles on such tools.",
  },
  {
    id: "M08",
    group: "meaning",
    query: "protect a company's laptops and cloud accounts from hackers",
    intent: "Security engineering: corporate IT security, cloud security, detection and response. 1: IT or infrastructure roles with a security part.",
  },

  // ---- exact term (11): a named thing, the plan's common-word role titles, and four queries the CEO
  // wrote as he would search (role, "remote", a place, in plain words: no structured filters) ----
  {
    id: "E01",
    group: "exact-term",
    query: "Rust",
    intent: "Jobs that use the Rust programming language in the role. 1: Rust listed as a nice-to-have. 0: rust in any other sense.",
  },
  {
    id: "E02",
    group: "exact-term",
    query: "SOC 2",
    intent: "Roles that run, own or engineer for SOC 2 compliance. 1: SOC 2 mentioned as one duty among many.",
  },
  {
    id: "E03",
    group: "exact-term",
    query: "Temporal",
    intent: "Jobs that use the Temporal workflow engine. 0: the word temporal in its ordinary sense.",
  },
  {
    id: "E04",
    group: "exact-term",
    query: "Pleo",
    intent: "Jobs at the company Pleo. 1: none; 0: other companies that mention it.",
  },
  {
    id: "E05",
    group: "exact-term",
    query: "software engineer",
    intent: "Software engineering roles of any kind or level. 1: engineering-adjacent roles (engineering manager, solutions engineer).",
  },
  {
    id: "E06",
    group: "exact-term",
    query: "product manager",
    intent: "Product manager roles of any level. 1: product owner, product operations, technical programme manager.",
  },
  {
    id: "E07",
    group: "exact-term",
    query: "senior product designer",
    intent: "Senior (or above) product designer roles. 1: product designer at another level, or UX/UI designer.",
  },

  {
    id: "E08",
    group: "exact-term",
    source: "ceo",
    query: "Remote backend engineer in Europe",
    intent: "Backend engineering roles that can be done remotely from Europe. 1: backend roles remote elsewhere, or hybrid in Europe; full-stack roles with a strong backend part.",
  },
  {
    id: "E09",
    group: "exact-term",
    source: "ceo",
    query: "Remote Product engineer in Europe",
    intent: "Product engineer roles (engineers who own product features end to end) that can be done remotely from Europe. 1: full-stack or frontend roles with product ownership, or product engineers not remote in Europe.",
  },
  {
    id: "E10",
    group: "exact-term",
    source: "ceo",
    query: "Remote Ruby Engineer",
    intent: "Engineering roles that use Ruby (or Rails) and can be done remotely. 1: Ruby roles that are not remote, or remote roles with Ruby as a nice-to-have.",
  },
  {
    id: "E11",
    group: "exact-term",
    source: "ceo",
    query: "Remote Full stack engineer Europe",
    intent: "Full-stack engineering roles that can be done remotely from Europe. 1: full-stack roles remote elsewhere or hybrid in Europe; frontend or backend roles that span the stack.",
  },

  // ---- filter-heavy (6): the filters are part of the question ----
  {
    id: "F01",
    group: "filter",
    query: "backend engineer",
    filters: { workplace: ["remote"], regions: ["EU"], functions: ["engineering"], seniority: ["senior", "staff"], salaryMinEur: 120_000 },
    intent: "Senior or staff backend engineering, remote in the EU, paying at least €120k. Every candidate already passes the filters: judge the words.",
  },
  {
    id: "F02",
    group: "filter",
    query: "machine learning engineer",
    filters: { countries: ["US"], workplace: ["onsite", "hybrid"] },
    intent: "ML engineer roles in the US, onsite or hybrid. 1: research scientist or ML-heavy data scientist roles.",
  },
  {
    id: "F03",
    group: "filter",
    query: "customer success manager",
    filters: { regions: ["Europe"] },
    intent: "Customer success manager roles in Europe. 1: account manager or onboarding roles.",
  },
  {
    id: "F04",
    group: "filter",
    query: "product designer",
    filters: { workplace: ["remote"], functions: ["design"] },
    intent: "Remote product designer roles. 1: other remote design roles (brand, UX research).",
  },
  {
    id: "F05",
    group: "filter",
    query: "account executive",
    filters: { countries: ["GB"], functions: ["sales"] },
    intent: "Account executive (closing sales) roles in the UK. 1: sales development or partnerships roles.",
  },
  {
    id: "F06",
    group: "filter",
    query: "engineering internship",
    filters: { seniority: ["intern", "junior"] },
    intent: "Engineering internships or graduate roles. 1: internships outside engineering.",
  },

  // ---- CV-shaped (6): synthetic paragraphs, no real person ----
  {
    id: "C01",
    group: "cv",
    query:
      "Machine learning engineer with five years of Python and PyTorch. I fine-tuned and evaluated language models for a document search product, built the evaluation pipeline and the serving stack on Kubernetes. I want an applied AI role where models reach real users, remote or hybrid in Europe.",
    intent: "Applied ML / LLM engineering roles this person qualifies for. 1: ML roles that are mostly research, or in a place they did not ask for.",
  },
  {
    id: "C02",
    group: "cv",
    query:
      "Frontend engineer, six years of React and TypeScript. I led a design system used by four product teams and care about accessibility and performance. Looking for a senior frontend or design-engineering role, hybrid in London or remote in the UK.",
    intent: "Senior frontend / design-engineer roles they qualify for. 1: full-stack roles with a strong frontend part.",
  },
  {
    id: "C03",
    group: "cv",
    query:
      "Data analyst moving into analytics engineering. Strong SQL, three years of dbt and Looker, built the company's revenue and churn models with finance. I want an analytics engineer or senior analyst role at a software company.",
    intent: "Analytics engineer or senior data analyst roles. 1: data engineer roles that are mostly modelling, or BI roles.",
  },
  {
    id: "C04",
    group: "cv",
    query:
      "Account executive with four years selling SaaS to mid-market companies, above quota three years running, full cycle from discovery to close. I want to sell a fintech or developer product, based in New York.",
    intent: "AE / closing sales roles they qualify for, ideally fintech or developer products, in New York. 1: sales roles elsewhere in the US or selling other products.",
  },
  {
    id: "C05",
    group: "cv",
    query:
      "Technical recruiter, five years hiring engineers for startups from seed to series C, comfortable owning the whole process and working with hiring managers. Looking for an in-house recruiting role, remote in the US.",
    intent: "In-house technical recruiter or talent partner roles. 1: other recruiting or people roles.",
  },
  {
    id: "C06",
    group: "cv",
    query:
      "Security engineer with AWS and identity experience: IAM, SSO, detection rules and incident response, and I ran two SOC 2 audits end to end. I want a cloud or corporate security role at a growing company, remote is fine.",
    intent: "Security engineering roles (cloud, corporate, detection) they qualify for. 1: GRC / compliance roles, or IT roles with a security part.",
  },
];

/**
 * The slim set the first real row rests on (CEO decision and PRD 003 amendment, 2026-12-17): 15 of
 * the 31, so the CEO labels ~75 cards instead of 650. Chosen by id order inside each group, before
 * any result was looked at, so nobody picked by outcome: the first four by meaning, E01 plus the
 * CEO's four (E08–E11), the first three filter and the first three CV queries. All four groups of
 * spec §10 are in; three a group is enough for one overall number, too few for per-group numbers.
 */
export const SLIM_IDS: readonly string[] = ["M01", "M02", "M03", "M04", "E01", "E08", "E09", "E10", "E11", "F01", "F02", "F03", "C01", "C02", "C03"];

/** The slim set's queries, in SLIM_IDS order. Throws on an id the gold set doesn't have. */
export function slimGold(gold: readonly RealGoldQuery[] = GOLD_REAL): RealGoldQuery[] {
  return SLIM_IDS.map((id) => {
    const q = gold.find((g) => g.id === id);
    if (!q) throw new Error(`slim id ${id} is not in the gold set`);
    return q;
  });
}
