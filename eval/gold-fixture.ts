// The fixture gold set: 30 queries over the synthetic corpus (fixtures/corpus), each with the job ids
// that are right answers. PR 6a; lesson 07. Spec §10 (four groups) and §20.4 (the fixture series).
//
// How the right answers were chosen. Not by pooling, and not by running the search: the corpus is
// ours, so every ad can be read. For each query the labeller (a) started from the needle it comes
// from, if any (scripts/corpus/needles.ts), (b) scanned the text of all 200 ads for the idea's
// words and their neighbours (a plain regex over the generated text, not the search), (c) read every
// ad the scan turned up, and (d) kept an ad only if a person typing the query would want to apply
// to it. The rule for (d):
//   - meaning, exact-term: the role itself does the thing. A company's "about" section that
//     mentions it does not make every job at that company an answer.
//   - filter: the structured filters are part of the query; exactly the listed jobs pass them, and
//     each fits the words.
//   - cv: the person described is qualified for the role and it fits what the paragraph says they
//     want (place, kind of work, contract).
// Ads that came close and were left out are named in `notes`, with the reason. Answers are job ids
// (the Ashby UUID the corpus derives from `slug/key`); the comment after each is `slug/key · title`.
//
// Rule carried from vagas: this file does not change after a result has been seen. A changed gold set
// gets a new version (the sha256 of this file, eval/score.ts) and starts a new series of rows. A
// labelling mistake found after seeing results is listed in the PR that fixes it, never edited quietly.

import type { SearchRequestInput } from "../src/lib/rag/filters";

export type GoldGroup = "meaning" | "exact-term" | "filter" | "cv";

export interface GoldQuery {
  /** Stable id: the group's letter and a number. */
  id: string;
  group: GoldGroup;
  /** Exactly what is sent as the search query. */
  query: string;
  /** Filter-heavy queries: the structured filters `search()` takes, as a person or PR 9's parser would send them. */
  filters?: SearchRequestInput["filters"];
  /** Job ids of the right answers. Never empty; at most one id per dedupe_key (checked by the test). */
  answers: readonly string[];
  /** The needle it comes from, if any. */
  needle?: string;
  /** Near misses left out, and why. */
  notes?: string;
}

export const GOLD_FIXTURE: readonly GoldQuery[] = [
  // ---- by meaning (10): the right ads avoid the searcher's words, or say them only in passing ----
  {
    id: "M01",
    group: "meaning",
    query: "make a video game playable for blind players",
    answers: ["4f832f1f-d7d8-4d9a-b304-e53222af0070"], // fernhollow/audio-programmer · Audio Programmer
    needle: "M1",
    notes: "The word 'disability' appears in many ads, only in equal-opportunity boilerplate.",
  },
  {
    id: "M02",
    group: "meaning",
    query: "reduce food waste in supermarkets",
    answers: [
      "1d694c80-97d4-4e35-8c8b-5f907bf2b5f1", // sundialgrocers/fresh-produce-planner · Fresh Produce Planner
      "05c04d5b-2e60-4a8e-b9b8-5ecc554fe821", // pebblestack/data-scientist-perishables · Data Scientist, Fresh & Perishables
    ],
    needle: "M2",
    notes:
      "Left out: sundialgrocers/category-manager (what is thrown away is one of five numbers it owns, not the job). Other pebblestack ads describe forecasting in their about section only.",
  },
  {
    id: "M03",
    group: "meaning",
    query: "help patients recover from surgery or an injury from their own home",
    answers: [
      "0cd4aaee-1be7-4817-a33a-c2d55661cb3c", // brindlewood/pt-telehealth · Physical Therapist (Telehealth)
      "8c1181f7-694c-4f12-8872-38811512a98b", // brindlewood/pt-telehealth-prn · Physical Therapist, PRN (Evenings & Weekends)
    ],
    needle: "M3",
    notes:
      "Left out: the other brindlewood roles (medical director, iOS engineer, care coordinator, clinical product specialist) support the therapists; they do not treat patients.",
  },
  {
    id: "M04",
    group: "meaning",
    query: "protect whales and dolphins from the noise of ships",
    answers: ["a6c44b62-f014-410b-b7b2-db72aeaa2439"], // kelpline/hydroacoustics-data-scientist · Data Scientist, Hydroacoustics
    needle: "M4",
    notes: "Left out: kelpline/ml-engineer-fuel mentions propeller fouling, a fuel question, not sound.",
  },
  {
    id: "M05",
    group: "meaning",
    query: "crop insurance that pays farmers quickly after a drought",
    answers: [
      "500a1356-c548-43a1-b86c-9647e1a98d45", // saltmarsh/parametric-product-analyst · Parametric Product Analyst
      "850f821c-de26-4b56-90e1-e2f3652baa01", // saltmarsh/claims-field-specialist · Claims Field Specialist
      "f825e4c8-96cc-4f2a-8831-f24d391b64a2", // saltmarsh/data-engineer-weather · Data Engineer, Weather Data
    ],
    needle: "M5",
    notes:
      "Added beyond the needle: data-engineer-weather owns the rainfall data the automatic payouts are calculated from. Left out: actuarial-analyst (reserves across all lines), agency-sales-rep (trains agents), underwriter (the heat policy for livestock, not rain), and the about section every saltmarsh ad shares.",
  },
  {
    id: "M06",
    group: "meaning",
    query: "build the product that nudges customers to pay their overdue invoices",
    answers: ["565c251e-bbb2-4335-81db-d6618102c5c0"], // quarrylane/product-manager-reminders · Product Manager, Reminders
    notes:
      "Every quarrylane ad says the company chases unpaid invoices (about section). Left out: content-marketing, whose first project is rewriting the reminder templates: marketing copy, not the product.",
  },
  {
    id: "M07",
    group: "meaning",
    query: "write the software that splits gratuities fairly between restaurant staff",
    answers: ["857172ea-5d6c-4039-9230-ef87ef52e55f"], // cobaltfern/senior-software-developer · Senior Software Developer, Tips & Pooling
    notes:
      "Left out: cobaltfern/payroll-specialist and implementation-specialist run or configure tip pools for customers; they do not write the software. The tip-pool paragraph is in every cobaltfern ad's about section.",
  },
  {
    id: "M08",
    group: "meaning",
    query: "machine learning to estimate what a cargo vessel consumes on each voyage",
    answers: ["0ba706d5-9642-453a-b11f-41d2303798ab"], // kelpline/ml-engineer-fuel · Machine Learning Engineer, Fuel Models
    notes:
      "Left out: kelpline/senior-platform-engineer and data-engineer-ais build the systems around the estimates, not the models; hydroacoustics mentions fuel savings as a side effect.",
  },
  {
    id: "M09",
    group: "meaning",
    query: "help warehouse robots see pallets with cameras and lidar",
    answers: ["2f9d5c72-da2b-40cf-a2df-1e6cdc79c89d"], // mossgrove/perception-engineer · Senior Perception Engineer
    notes:
      "Left out: mossgrove/robotics-software-intern (perception is one team among four it may join), motion-planning (uses perception's estimate), supply-chain (buys lidar units).",
  },
  {
    id: "M10",
    group: "meaning",
    query: "check whether secondhand designer handbags are genuine",
    answers: ["74d53265-1469-496e-b90e-90e8818d3162"], // atelierbrume/authentificateur-maroquinerie · Authentificateur·rice Maroquinerie (CDI)
    notes:
      "The answer is written in French. Every other atelierbrume ad mentions the authentication room and handbags in English, in its about section; none of those roles authenticates.",
  },

  // ---- exact term (8): the term is in these ads and nowhere else ----
  {
    id: "E01",
    group: "exact-term",
    query: "OCaml",
    answers: [
      "7d1ee76f-4f9f-4bb1-9fea-5c3d7587d563", // lumenfold/senior-engineer-clause-parser · Senior Software Engineer, Clause Parser
      "0782bab5-d15c-4832-8f41-c79909a42f56", // paperlantern/compiler-engineer · Compiler Engineer, Workflow DSL
    ],
    needle: "E1",
  },
  {
    id: "E02",
    group: "exact-term",
    query: "Zig",
    answers: ["5db3cf9f-821d-42e9-8d5e-0e0becec2780"], // paperlantern/systems-engineer-storage · Systems Engineer, Storage
    needle: "E2",
  },
  {
    id: "E03",
    group: "exact-term",
    query: "COBOL mainframe",
    answers: ["e8646977-a353-4f69-95ff-19dd7b03536e"], // saltmarsh/legacy-systems-engineer · Legacy Systems Engineer (COBOL)
    needle: "E3",
  },
  {
    id: "E04",
    group: "exact-term",
    query: "NEBOSH",
    answers: [
      "ff8e6100-33c6-497a-8730-77ca24039eb5", // windrow/hs-manager · Health & Safety Manager
      "9783a4b1-7df1-47f3-9bf4-d3d0ec5b1372", // windrow/installation-supervisor · Installation Supervisor, Scotland
    ],
    needle: "E4",
  },
  {
    id: "E05",
    group: "exact-term",
    query: "HL7 FHIR",
    answers: [
      "e3328e6f-911c-4ae1-882a-3036cb37439e", // brindlewood/integrations-engineer · Integrations Engineer, EHR
      "467f85f4-fa6a-434e-a084-570df42d5a90", // brindlewood/senior-data-analyst-outcomes · Senior Data Analyst, Clinical Outcomes
    ],
    needle: "E5",
  },
  {
    id: "E06",
    group: "exact-term",
    query: "SOC 2",
    answers: [
      "3a894422-db80-4cf6-a9a7-56e843043ca8", // quarrylane/security-engineer · Security Engineer
      "fc85a950-d7c0-4a24-b6cc-beba338fea31", // lumenfold/it-security-lead · IT & Security Lead
      "80d6bde4-7674-42bf-8172-702c0592b3a6", // gullwing/customer-trust-engineer · Customer Trust Engineer
    ],
    needle: "E6",
  },
  {
    id: "E07",
    group: "exact-term",
    query: "Thistlecove",
    answers: [
      "9a030426-1810-4777-a766-6ab432801472", // thistlecove/senior-scientist-enzyme · Senior Scientist, Enzyme Engineering
      "dbc2981c-459e-4f78-8866-73bf67b14ac3", // thistlecove/research-associate · Research Associate II, Protein Expression
      "8d7832ea-fc7d-48be-90c7-c4bd3726fa90", // thistlecove/computational-biologist · Computational Biologist
      "577e73d9-f293-4f0d-99f7-a314e01a4863", // thistlecove/process-engineer · Process Development Engineer, Scale-up
      "574d98ea-b440-4254-b154-3fed5fcbad4f", // thistlecove/lab-operations · Lab Operations Coordinator
      "1861925e-6a3c-446b-ad00-bb768d2a7731", // thistlecove/intern-summer · Summer Intern, Analytical Chemistry
      "8d215777-6f51-43c9-a611-e2ad64ce13ba", // thistlecove/head-of-bd · Head of Business Development
    ],
    needle: "E7",
    notes: "A company name: every one of its seven ads is an answer, so recall@10 can reach 1 only if all seven make the top 10.",
  },
  {
    id: "E08",
    group: "exact-term",
    query: "Elixir backend",
    answers: ["77f7b7f2-571f-4272-ae21-42ac704fc2c9"], // casaribeira/engenheiro-backend · Engenheiro(a) de Software Backend (Elixir)
    notes:
      "The answer is in Portuguese. Elixir is also named in casaribeira/senior-python (the service next to the Elixir engine is Python), qa-engineer (reads Elixir now and then) and head-of-engineering (the stack): none is an Elixir backend job.",
  },

  // ---- filter-heavy (6): the filters select exactly the answers; the words must match them too ----
  {
    id: "F01",
    group: "filter",
    query: "senior software engineer",
    filters: { workplace: ["remote"], regions: ["EU"], functions: ["engineering"], seniority: ["senior"], salaryMinEur: 120_000 },
    answers: [
      "7b1ab3a2-ab6c-4740-882f-6d988d6a6852", // quarrylane/senior-backend-ledger · Senior Backend Engineer, Ledger
      "d155bb3b-b571-447a-b2c9-ac75b964c10d", // kelpline/senior-platform-engineer · Senior Platform Engineer
    ],
    needle: "F1",
  },
  {
    id: "F02",
    group: "filter",
    query: "data scientist",
    filters: { workplace: ["hybrid"], countries: ["GB"], functions: ["data"], salaryMinEur: 95_000 },
    answers: [
      "e22ebc51-b3e0-4c20-ac40-a9db7c98b4f9", // quarrylane/lead-data-scientist-risk · Lead Data Scientist, Risk
      "7f6b8091-c522-427e-9288-4a2ff55b5888", // plumbline/senior-data-scientist · Senior Data Scientist
    ],
    needle: "F2",
  },
  {
    id: "F03",
    group: "filter",
    query: "software engineer",
    filters: { workplace: ["onsite"], countries: ["US"], functions: ["engineering"], seniority: ["intern", "junior"] },
    answers: [
      "0a1db80d-16e8-4124-91e6-ae94e5295449", // mossgrove/junior-embedded-engineer · Junior Embedded Software Engineer
      "61b21a1c-a85c-440b-9b70-49c235156a5f", // mossgrove/robotics-software-intern · Robotics Software Intern (Summer 2027)
      "ba0b35d5-17fb-4105-9371-e48559e3e103", // saltmarsh/software-engineer-i · Software Engineer I
    ],
    needle: "F3",
  },
  {
    id: "F04",
    group: "filter",
    query: "design",
    filters: { workplace: ["remote"], regions: ["Worldwide"], functions: ["design"] },
    answers: [
      "966946d3-f7d1-43e7-972f-996e3a116d07", // paperlantern/product-designer · Product Designer
      "06bd42f0-9d4b-4bd4-a070-276b87c70484", // quillon/clinical-illustrator · Illustrator, Learning Content
    ],
    needle: "F4",
  },
  {
    id: "F05",
    group: "filter",
    query: "account executive",
    filters: { workplace: ["hybrid"], countries: ["DE"], functions: ["sales"] },
    answers: [
      "d41d3984-e5db-4ad0-bbdb-715c0d6abb88", // pebblestack/ae-dach · Account Executive, DACH
      "ac54f43b-bab3-497b-bcfb-813c12491e07", // pebblestack/ae-dach-mid-market · Mid-Market Account Executive, DACH
    ],
    needle: "F5",
  },
  {
    id: "F06",
    group: "filter",
    query: "product manager",
    filters: { workplace: ["hybrid"], functions: ["product"], salaryMinEur: 100_000 },
    answers: [
      "839b222e-b46d-44e5-9906-2e46fa171f8a", // pebblestack/senior-product-manager · Senior Product Manager, Replenishment
      "565c251e-bbb2-4335-81db-d6618102c5c0", // quarrylane/product-manager-reminders · Product Manager, Reminders
    ],
    notes: "Left out by the filters: gullwing/product-manager is remote.",
  },

  // ---- CV-shaped (6): an invented person's paragraph, sent as the query ----
  {
    id: "C01",
    group: "cv",
    query:
      "Backend engineer with seven years of Python, the last five on Django and PostgreSQL. I built the invoicing and double-entry ledger at a subscription billing company, including reconciliation against bank statements and the month-end close with finance. Comfortable with Celery, careful migrations on large tables and on-call. I want to stay on payments or accounting systems, remote or hybrid somewhere in Europe.",
    answers: [
      "7b1ab3a2-ab6c-4740-882f-6d988d6a6852", // quarrylane/senior-backend-ledger · Senior Backend Engineer, Ledger
      "324c4da2-167c-4c17-96cb-8050109fd05a", // quarrylane/backend-bank-feeds · Backend Engineer, Bank Feeds
    ],
    needle: "C1",
    notes:
      "Left out: casaribeira/senior-python (Python in Lisbon, but surf-school scheduling, not payments), pebblestack/senior-backend-kotlin (Kotlin).",
  },
  {
    id: "C02",
    group: "cv",
    query:
      "Registered nurse (RN) with nine years on surgical and acute medical wards, the last three as a charge nurse who also mentored student nurses on placement. I have helped our ward pilot a new electronic observations system and enjoyed it more than I expected. I would like to move out of bedside care and into a health or education technology company, where clinical judgement shapes the product.",
    answers: [
      "8df5becb-43a1-4603-8db0-9244f959d2d7", // quillon/clinical-content-lead · Clinical Content Lead
      "43654396-08c6-4def-b145-d6f9f351aace", // brindlewood/clinical-product-specialist · Clinical Product Specialist
    ],
    needle: "C2",
    notes:
      "Left out: quillon/midwifery-educator (needs a midwife), quillon/learning-scientist (a research methods role), brindlewood/care-coordinator (patient-facing scheduling, not product).",
  },
  {
    id: "C03",
    group: "cv",
    query:
      "Data analyst based in Madrid, four years in retail analytics. Strong SQL, I build and test dbt models, and I make dashboards that store managers actually open. Native Spanish speaker, fluent English. Looking for an analytics role I can do from Madrid, ideally close to customers or the business rather than pure research.",
    answers: [
      "1f100462-ce70-402d-84f3-7362eb2c2af5", // pebblestack/analytics-engineer-madrid · Analytics Engineer
      "1f6c842c-f214-4858-b77f-ccd8454ee0bc", // pebblestack/customer-data-analyst-iberia · Customer Data Analyst, Iberia
    ],
    needle: "C3",
    notes: "Other dbt ads (brindlewood, kelpline, saltmarsh, sundialgrocers) are not in Madrid.",
  },
  {
    id: "C04",
    group: "cv",
    query:
      "Qualified electrician in England, happy to work from any depot: NVQ Level 3, 18th Edition, and the inspection and testing certificate. For the last two years I have fitted home batteries and hybrid inverters alongside solar panels, mostly on domestic jobs. I have my own tools and a clean licence. I want self-employed contract work doing installs, paid weekly, not a desk or supervisory job.",
    answers: [
      "d89e0203-5ec3-4c0f-97bc-d7756c413f43", // windrow/battery-installer-leeds · Battery Storage Installer (Contract)
      "74feb436-eedd-409f-9ae0-53d74b231262", // windrow/battery-installer-bristol · Electrician, Home Batteries & Solar (Contract)
    ],
    needle: "C4",
    notes: "Left out: windrow/installation-supervisor (a supervisory role, which the paragraph rules out).",
  },
  {
    id: "C05",
    group: "cv",
    query:
      "Just finished a computer science degree. I was on my university's robotics team for three years, where I wrote motor control and sensor code for our competition robot, and I have a couple of Rust side projects, including firmware for a small rover on a microcontroller. Looking for my first job, or an internship, building software for real robots.",
    answers: [
      "0a1db80d-16e8-4124-91e6-ae94e5295449", // mossgrove/junior-embedded-engineer · Junior Embedded Software Engineer
      "61b21a1c-a85c-440b-9b70-49c235156a5f", // mossgrove/robotics-software-intern · Robotics Software Intern (Summer 2027)
    ],
    needle: "C5",
    notes:
      "Left out: saltmarsh/software-engineer-i (junior, but insurance software, no robots), trundlepike/routing-engineer and mossgrove/motion-planning (need years of experience).",
  },
  {
    id: "C06",
    group: "cv",
    query:
      "Commercial manager in Piraeus with eight years selling marine equipment and class services to dry bulk and tanker owners. Native Greek, fluent English. I know the family-owned shipping companies on the coast personally and I can talk about fuel consumption and emissions regulation with their technical superintendents. Looking for a sales role selling to shipowners.",
    answers: ["3cded9b0-e14c-4136-9a3c-c1e4b16e8437"], // kelpline/account-executive-greece · Account Executive, Shipowners (Greece)
    notes: "Left out: kelpline/marine-engineer (based partly in Greece, but an engineering role).",
  },
];
