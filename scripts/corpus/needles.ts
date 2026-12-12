// The retrieval needles planted in the corpus, one list per query group of spec §10. PR 2b.
//
// A needle is an idea or a term with a known set of right answers (job references `slug/key`).
// PR 6 writes the gold queries from these; this file only says what is in the corpus, and the
// corpus test checks it mechanically where it can:
//   - exact-term: the term appears in exactly the answers, in no other ad;
//   - meaning: none of the answers contains the obvious words, so only meaning can find them;
//   - filter: the predicate over the normalised rows selects exactly the answers;
//   - cv: every answer mentions what the profile is built around.

import type { JobRow } from "../../src/lib/normalise/job";

// spec §7 (CTO, 2026-12-12): a region filter also matches its member countries, so "EU" means the
// `EU` tag or any EU member country. The search's own table doesn't exist yet (PR 7); this copy
// only decides the needle's answers.
const EU_MEMBERS = new Set(
  "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(" "),
);
const inEu = (r: JobRow) => r.regions.includes("EU") || r.countries.some((c) => EU_MEMBERS.has(c));

export type NeedleGroup = "meaning" | "exact-term" | "filter" | "cv";

export interface Needle {
  id: string;
  group: NeedleGroup;
  /** What the needle is, in one line. Not a gold query. */
  idea: string;
  /** `slug/key` of every right answer. */
  answers: string[];
  /** exact-term: must match each answer's title + plain text, and no other ad's. */
  term?: RegExp;
  /** meaning: must match none of the answers. */
  avoid?: RegExp;
  /** filter: over the listed jobs' normalised rows, true for exactly the answers. */
  filter?: (row: JobRow) => boolean;
  /** cv: each must match every answer. */
  mention?: RegExp[];
}

export const NEEDLES: readonly Needle[] = [
  // ---- by meaning: the ad never uses the words a searcher would ----
  {
    id: "M1",
    group: "meaning",
    idea: "Making a game playable by people who cannot see the screen.",
    answers: ["fernhollow/audio-programmer"],
    avoid: /\b(blind\w*|accessib\w*|a11y|visually impaired|visual impairments?|low vision|screen readers?|sight\w*)\b/i,
  },
  {
    id: "M2",
    group: "meaning",
    idea: "Reducing how much fresh food shops end up throwing out.",
    answers: ["sundialgrocers/fresh-produce-planner", "pebblestack/data-scientist-perishables"],
    avoid: /\b(wast(e|ed|es|ing|age|eful))\b/i,
  },
  {
    id: "M3",
    group: "meaning",
    idea: "Helping people get back to normal movement after an operation or an accident, from home.",
    answers: ["brindlewood/pt-telehealth", "brindlewood/pt-telehealth-prn"],
    avoid: /\b(recover\w*|injur\w*|rehab\w*)\b/i,
  },
  {
    id: "M4",
    group: "meaning",
    idea: "Protecting sea creatures from the sound that ships make underwater.",
    answers: ["kelpline/hydroacoustics-data-scientist"],
    avoid: /\b(whales?|dolphins?|marine mammals?|marine life|wildlife|animals?|noise pollution)\b/i,
  },
  {
    id: "M5",
    group: "meaning",
    idea: "Paying farmers out quickly when a dry season ruins the harvest.",
    answers: ["saltmarsh/parametric-product-analyst", "saltmarsh/claims-field-specialist"],
    avoid: /\b(droughts?|crop failures?|failed harvests?|harvest failures?)\b/i,
  },

  // ---- exact terms that appear in one to three ads only ----
  {
    id: "E1",
    group: "exact-term",
    idea: "OCaml (a programming language).",
    answers: ["lumenfold/senior-engineer-clause-parser", "paperlantern/compiler-engineer"],
    term: /\bOCaml\b/i,
  },
  {
    id: "E2",
    group: "exact-term",
    idea: "Zig (a programming language).",
    answers: ["paperlantern/systems-engineer-storage"],
    term: /\bZig\b/,
  },
  {
    id: "E3",
    group: "exact-term",
    idea: "COBOL, on a mainframe policy system.",
    answers: ["saltmarsh/legacy-systems-engineer"],
    term: /\bCOBOL\b/i,
  },
  {
    id: "E4",
    group: "exact-term",
    idea: "NEBOSH (a UK health and safety qualification).",
    answers: ["windrow/hs-manager", "windrow/installation-supervisor"],
    term: /\bNEBOSH\b/i,
  },
  {
    id: "E5",
    group: "exact-term",
    idea: "HL7 / FHIR (healthcare data standards).",
    answers: ["brindlewood/integrations-engineer", "brindlewood/senior-data-analyst-outcomes"],
    term: /\b(FHIR|HL7)\b/,
  },
  {
    id: "E6",
    group: "exact-term",
    idea: "SOC 2 (a security audit report).",
    answers: ["quarrylane/security-engineer", "lumenfold/it-security-lead", "gullwing/customer-trust-engineer"],
    term: /\bSOC ?2\b/i,
  },
  {
    id: "E7",
    group: "exact-term",
    idea: "A company name: Thistlecove. Every Thistlecove ad, no other.",
    answers: [
      "thistlecove/senior-scientist-enzyme",
      "thistlecove/research-associate",
      "thistlecove/computational-biologist",
      "thistlecove/process-engineer",
      "thistlecove/lab-operations",
      "thistlecove/intern-summer",
      "thistlecove/head-of-bd",
    ],
    term: /\bThistlecove\b/i,
  },

  // ---- filter-heavy: combinations few ads satisfy ----
  {
    id: "F1",
    group: "filter",
    idea: "Remote, in the EU (tag or member country), senior engineering, salary up to at least €120k.",
    answers: ["quarrylane/senior-backend-ledger", "kelpline/senior-platform-engineer"],
    filter: (r) =>
      r.workplace === "remote" &&
      inEu(r) &&
      r.function === "engineering" &&
      r.seniority === "senior" &&
      (r.salaryMaxEur ?? 0) >= 120_000,
  },
  {
    id: "F2",
    group: "filter",
    idea: "Hybrid, in the UK, data role, salary up to at least €95k (about £80k).",
    answers: ["quarrylane/lead-data-scientist-risk", "plumbline/senior-data-scientist"],
    filter: (r) => r.workplace === "hybrid" && r.countries.includes("GB") && r.function === "data" && (r.salaryMaxEur ?? 0) >= 95_000,
  },
  {
    id: "F3",
    group: "filter",
    idea: "On-site in the US, engineering, intern or junior.",
    answers: ["mossgrove/junior-embedded-engineer", "mossgrove/robotics-software-intern", "saltmarsh/software-engineer-i"],
    filter: (r) =>
      r.workplace === "onsite" &&
      r.countries.includes("US") &&
      r.function === "engineering" &&
      (r.seniority === "intern" || r.seniority === "junior"),
  },
  {
    id: "F4",
    group: "filter",
    idea: "Remote from anywhere in the world, design.",
    answers: ["paperlantern/product-designer", "quillon/clinical-illustrator"],
    filter: (r) => r.workplace === "remote" && r.regions.includes("Worldwide") && r.function === "design",
  },
  {
    id: "F5",
    group: "filter",
    idea: "Hybrid, in Germany, sales.",
    answers: ["pebblestack/ae-dach", "pebblestack/ae-dach-mid-market"],
    filter: (r) => r.workplace === "hybrid" && r.countries.includes("DE") && r.function === "sales",
  },

  // ---- CV-shaped: ads a specific synthetic profile clearly fits ----
  {
    id: "C1",
    group: "cv",
    idea: "A backend engineer, about seven years of Python and Django, who has built billing or ledger systems and wants remote or hybrid work in Europe.",
    answers: ["quarrylane/senior-backend-ledger", "quarrylane/backend-bank-feeds"],
    mention: [/\bPython\b/, /\bDjango\b/],
  },
  {
    id: "C2",
    group: "cv",
    idea: "A registered nurse with years of ward experience who wants to move into health or education software.",
    answers: ["quillon/clinical-content-lead", "brindlewood/clinical-product-specialist"],
    mention: [/\b(registered nurse|RN)\b/i],
  },
  {
    id: "C3",
    group: "cv",
    idea: "A data analyst in Madrid, strong in SQL and dbt, fluent in Spanish.",
    answers: ["pebblestack/analytics-engineer-madrid", "pebblestack/customer-data-analyst-iberia"],
    mention: [/\bSQL\b/, /\bdbt\b/, /\bSpanish\b/],
  },
  {
    id: "C4",
    group: "cv",
    idea: "A qualified UK electrician who has installed home batteries and wants contract field work.",
    answers: ["windrow/battery-installer-leeds", "windrow/battery-installer-bristol"],
    mention: [/\b18th Edition\b/i, /\bbatter(y|ies)\b/i],
  },
  {
    id: "C5",
    group: "cv",
    idea: "A new computer science graduate with Rust side projects and a university robotics team.",
    answers: ["mossgrove/junior-embedded-engineer", "mossgrove/robotics-software-intern"],
    mention: [/\bRust\b/, /\brobot/i],
  },
];
