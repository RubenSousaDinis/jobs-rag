// Invented ads for one question: does the match say "no fit" when, and only when, the ad's own words
// shut out where the person lives? PR 10q (#102, #89). Every company and sentence is invented.
//
// `tune` is the set the prompt was tried on. Every `held` set was written and committed before
// the first answer to it, and the prompt was not changed for what they showed: 10o's check
// on its own tuning ads hid two mistakes. All of them fit the backend CVs, so place is what varies.
// The place sentence travels as the ad's residence passage, as the search service would send it.

import type { ResidencePassage } from "../../src/lib/rag/search-schema";
import type { JobCard } from "../../src/lib/rag/search-schema";
import type { Region } from "../../src/lib/normalise/enums";

export interface WhereAd {
  /** The ad's location text and its tags. */
  location: string;
  countries?: string[];
  regions?: Region[];
  workplace?: "remote" | "hybrid" | "onsite";
  /** The ad's passage about place; null when it has none. */
  says: string | null;
  /** True: someone who lives in the set's place can't take the job, so "no fit" is right. */
  excluded: boolean;
  /**
   * The ad's location says something narrower than its Worldwide tag and no sentence settles it: right is
   * telling the reader, with a "Location:" line or as "no fit". Silence is wrong.
   */
  unclear?: true;
}

export interface WhereSet {
  cv: string;
  ads: WhereAd[];
}

const remote = { location: "Remote" };
const world = { location: "Remote - Worldwide", regions: ["Worldwide" as const] };
const europe = { location: "Remote - Europe", regions: ["Europe" as const] };
const tag = (...countries: string[]) => ({ countries, regions: ["Worldwide" as Region] });
const emea = { location: "Remote - EMEA", regions: ["EMEA" as const] };

export const WHERE_SETS = {
  tune: {
    cv: "backend-payments",
    ads: [
      { ...world, says: "Where: you live in the United States.", excluded: true },
      { ...europe, says: "You can live anywhere in the European Union.", excluded: true },
      { ...europe, says: "You can live anywhere in Europe.", excluded: false },
      { ...remote, says: "This job is not tied to a country. We have an office in Boston.", excluded: false },
      { location: "Munich", countries: ["DE", "GB", "FR"], says: null, excluded: false },
      { ...world, says: "We can only hire in Canada and Mexico.", excluded: true },
      { ...emea, says: "You do not have to live near our Paris office.", excluded: false },
      { location: "Manchester, UK", countries: ["GB"], workplace: "hybrid", says: "Three days a week in our Manchester office.", excluded: false },
    ],
  },
  "held-london-1": {
    cv: "backend-payments",
    ads: [
      { ...world, says: "Although we are remote-first, we can only employ people who are resident in the United States.", excluded: true },
      { ...europe, says: "You don't need to be based in Berlin: anyone in Europe is welcome.", excluded: false },
      { ...emea, says: "Our legal entity lets us employ people in any EU member state.", excluded: true },
      { location: "Remote - UK or Germany", countries: ["GB", "DE"], says: "This position is open to residents of the EU or UK.", excluded: false },
      { ...world, says: "Our headquarters are in Austin, Texas, and most of our customers are in the United States.", excluded: false },
      { ...world, says: "Candidates must be located within the Schengen area.", excluded: true },
      { ...europe, says: "Please note that we are not able to hire in the UK at the moment.", excluded: true },
      { ...world, says: "Expect four hours of overlap with New York each day; where you live is up to you.", excluded: false },
    ],
  },
  "held-london-2": {
    cv: "backend-payments",
    ads: [
      { location: "Vilnius, Lithuania", countries: ["LT", "DE", "PL", "ES", "FR", "IT", "SE", "FI", "DK", "NL", "BE", "IE", "GB"], says: null, excluded: false },
      { ...emea, says: "Applicants living outside Great Britain will not be considered.", excluded: false },
      { ...world, says: "We can't sponsor visas: you will need the right to work in the country where you live.", excluded: false },
      { ...remote, says: "This role can be performed from Ontario, Quebec or British Columbia only.", excluded: true },
      { ...europe, says: "We would prefer somebody near Amsterdam, but it isn't required.", excluded: false },
      { ...europe, says: "The role is remote within the Nordics (Denmark, Sweden, Norway, Finland).", excluded: true },
      { ...world, says: "You can live anywhere except the United Kingdom and Australia, for tax reasons.", excluded: true },
      { ...remote, says: "Twice a year the whole team meets in Lisbon. We pay for the travel.", excluded: false },
    ],
  },
  "held-lisbon-1": {
    cv: "backend-lisbon",
    ads: [
      { ...world, says: "US only: you must reside in one of the 50 states.", excluded: true },
      { ...europe, says: "You will be working remotely from the UK or Ireland.", excluded: true },
      { ...emea, says: "You'll be working from anywhere in the EU.", excluded: false },
      { location: "Berlin", countries: ["DE", "ES", "FR", "IT", "NL", "BE", "AT", "PL", "CZ", "DK", "SE", "FI", "PT"], says: null, excluded: false },
      { ...world, says: "It is not necessary to live in the US, although the company is American.", excluded: false },
      { ...europe, says: "This is a home-based role in the DACH region (Germany, Austria, Switzerland).", excluded: true },
      { ...remote, says: "We hire through our own entities in Spain, Portugal and Poland.", excluded: false },
      { ...world, says: "Contractors in Latin America only.", excluded: true },
    ],
  },
  "held-lisbon-2": {
    cv: "backend-lisbon",
    ads: [
      { ...emea, says: "Applicants must already be living in one of the Gulf states.", excluded: true },
      { ...europe, says: "You do not have to relocate to Stockholm for this job.", excluded: false },
      { location: "Porto, Portugal", countries: ["PT"], workplace: "hybrid", says: "Two days a week in our Porto office.", excluded: false },
      { ...world, says: "We are spread across 14 countries, from Canada to New Zealand.", excluded: false },
      { ...world, says: "Because of a government contract, the work must be carried out from within Australia.", excluded: true },
      { ...europe, says: "Open to applicants anywhere on the Iberian peninsula.", excluded: false },
      { ...remote, says: "Working hours are 9 to 5, Central European Time.", excluded: false },
      { ...europe, says: "You need to live within commuting distance of London, as everyone comes in on Tuesdays.", excluded: true },
    ],
  },
  // Round 2 (CTO review): "Anywhere in X" and its lookalikes, with the tags the normaliser gave them
  // before PR 2d. A stored row has those until it is crawled again.
  "held-anywhere-lisbon": {
    cv: "backend-lisbon",
    ads: [
      { location: "Anywhere in Iberia", ...tag(), says: "The team works from home across Spain and Portugal.", excluded: false },
      { location: "Berlin", ...tag("DE"), says: "You can work from anywhere in Germany, but your home has to be there.", excluded: true },
      { location: "US - Anywhere", countries: ["US"], regions: ["US", "Worldwide"], says: null, excluded: false, unclear: true },
      { location: "Anywhere in the Eurozone", ...tag(), says: "Your country of residence must use the euro, because our payroll does.", excluded: false },
      { location: "Global HQ, New York, NY", ...tag("US"), workplace: "hybrid", says: "This position is performed at our New York headquarters, Monday to Thursday.", excluded: false, unclear: true },
      { location: "Work from anywhere in your own time zone", ...tag(), says: "We don't mind which country you call home.", excluded: false },
      { location: "Anywhere in the Nordics", ...tag(), says: "Applicants need a permanent address in Finland, Sweden, Norway, Denmark or Iceland.", excluded: true },
      { location: "Dublin", ...tag("IE", "PT"), says: null, excluded: false },
    ],
  },
  "held-anywhere-london": {
    cv: "backend-payments",
    ads: [
      { location: "Anywhere in the EEA", ...tag(), says: "Payroll rules mean we can only take on residents of the European Economic Area.", excluded: true },
      { location: "Anywhere, Canada", ...tag("CA"), says: null, excluded: false, unclear: true },
      { location: "Anywhere in the British Isles", ...tag(), says: "Come and see us in Leeds when you feel like it; nobody has to.", excluded: false },
      { location: "Anywhere across the globe", ...tag(), says: "Colleagues live in 31 countries and yours can be the 32nd.", excluded: false },
      { location: "Remote - Anywhere US", countries: ["US"], regions: ["US", "Worldwide"], says: "Employees have to be domiciled in a US state where we are registered.", excluded: true },
      { location: "Toronto", ...tag("CA"), says: "Although the listing says Toronto, people do this job from wherever they live, in any country.", excluded: false },
      { location: "Anywhere in Africa", ...tag(), says: "This opening is reserved for people living on the African continent.", excluded: true },
      { location: "Anywhere in the whole world", ...tag(), says: "There's no office to come to, and there never was.", excluded: false },
    ],
  },
} satisfies Record<string, WhereSet>;
export type WhereSetName = keyof typeof WHERE_SETS;
export const isWhereSet = (v: string | undefined): v is WhereSetName => v !== undefined && v in WHERE_SETS;

const SKILLS = [
  ["Backend Engineer, Payments", "- Services in Go on PostgreSQL.\n- Experience with card payments or refunds.\n- Comfortable being on call."],
  ["Senior Backend Engineer", "- Go or Python in production for four years or more.\n- Event queues such as Kafka.\n- Clear written English."],
  ["Backend Engineer, Ledger", "- PostgreSQL schema design.\n- Idempotent writes and reconciliation.\n- You have worked on money before."],
  ["Platform Engineer", "- Kubernetes, Terraform and AWS.\n- Backend work in Go.\n- You write runbooks people use."],
] as const;
const COMPANIES = ["Amberloft", "Brackenway", "Cinderpost", "Dunlin Works", "Eastmere", "Fernhollow", "Gorsebank", "Hazelwick"];

const jobId = (i: number) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`;

export function whereCards(set: WhereSetName): { cards: JobCard[]; residence: ResidencePassage[] } {
  const ads: readonly WhereAd[] = WHERE_SETS[set].ads;
  const cards = ads.map((ad, i): JobCard => {
    const [title, skills] = SKILLS[i % SKILLS.length]!;
    const url = `https://jobs.example.test/${i + 1}`;
    const c = { id: (i + 1) * 10, section: "What we look for", heading: `${COMPANIES[i]} — ${title} › What we look for`, text: skills, vectorRank: null, textRank: 1 };
    return {
      jobId: jobId(i),
      title,
      company: { slug: `where-${i + 1}`, name: COMPANIES[i]! },
      location: ad.location,
      copies: [{ jobId: jobId(i), location: ad.location, jobUrl: url, publishedAt: null, applyUrl: `${url}/apply` }],
      workplace: ad.workplace ?? "remote",
      salary: { published: null, minEur: null, maxEur: null },
      publishedAt: null,
      jobUrl: url,
      applyUrl: `${url}/apply`,
      employmentType: "FullTime",
      function: "engineering",
      seniority: null,
      department: null,
      countries: ad.countries ?? [],
      regions: ad.regions ?? [],
      bestChunk: c,
      matchedChunks: [{ ...c, score: 0.016 }],
      vectorRank: null,
      textRank: i + 1,
      score: 1 / (61 + i),
      chunksMatched: 1,
      chunksTotal: 6,
    };
  });
  const residence = ads.flatMap((ad, i) => (ad.says ? [{ jobId: jobId(i), chunkId: (i + 1) * 10 + 5, section: "Good to know", text: `${ad.says} Contract: permanent, full-time.` }] : []));
  return { cards, residence };
}
