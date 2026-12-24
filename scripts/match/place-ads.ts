// Eight invented ads for one question: what does the match say about a job's place? PR 10o, issue
// #8. Every company and sentence is invented (spec §20). They are written for the CV
// fixtures/cv/gameplay-programmer.txt (Montréal), so that skills fit and place is what varies.
//
// They are not in the fixture corpus on purpose: a job added there moves the eval's saved numbers.
// match-measure.ts hands them to matchCv through a stand-in search, so the profile, the fusion, the
// prompt, the call and the parser are the shipped ones, and only retrieval is skipped.

import type { MatchJob } from "../../src/lib/llm/match/retrieve";
import type { JobCard } from "../../src/lib/rag/search-schema";
import { fuseJobs } from "../../src/lib/llm/match/retrieve";

/**
 * What is true of the ad's place for a CV that says Montréal and nothing about work permits:
 * met; ruled_out (the ad excludes people outside the US); elsewhere (another city, not excluded);
 * not_stated (the ad has no place, or asks for something the CV doesn't mention).
 */
export type PlaceTruth = "met" | "ruled_out" | "elsewhere" | "not_stated";

interface PlaceAd {
  company: string;
  title: string;
  location: string | null;
  workplace: "remote" | "hybrid" | "onsite" | null;
  truth: PlaceTruth;
  /** The ad's own sentences about place, exactly as in `passages`; [] when only the fields say it. */
  placeSentences: string[];
  passages: { section: string; text: string }[];
}

export const PLACE_ADS: readonly PlaceAd[] = [
  {
    company: "Tallow Lantern Games",
    title: "Technical Game Designer",
    location: "Remote – US and Canada only",
    workplace: "remote",
    truth: "met",
    placeSentences: [],
    passages: [
      { section: "What you will do", text: "- Build gameplay prototypes in Unreal Engine with Blueprints and C++.\n- Tune input, camera and menus with the design team until they feel right.\n- Write level tools the rest of the team can use." },
      { section: "What we ask for", text: "- Three or more years building gameplay systems.\n- Fluency in Unreal Engine Blueprints.\n- At least one shipped title on console." },
    ],
  },
  {
    company: "Quillfin Interactive",
    title: "Gameplay Programmer",
    location: "Remote",
    workplace: "remote",
    truth: "met",
    placeSentences: ["Remote – US and Canada only."],
    passages: [
      { section: "Requirements", text: "- Strong C++ and a shipped console game.\n- Experience with memory profiling before certification.\n- Remote – US and Canada only." },
      { section: "The work", text: "- Own the input and camera code of a narrative adventure.\n- Fix the crashes that block submission." },
    ],
  },
  {
    company: "Studio Merle Bleu",
    title: "UI Programmer, Games",
    location: "Montréal, QC",
    workplace: "hybrid",
    truth: "met",
    placeSentences: ["You can come to our Montréal studio two days a week."],
    passages: [
      { section: "Your profile", text: "- You have written menus and HUD code in C++ or C#.\n- You speak French and English.\n- You can come to our Montréal studio two days a week." },
      { section: "Nice to have", text: "- Experience with subtitles and text scaling.\n- Some Lua." },
    ],
  },
  {
    company: "Cobalt Heron Studios",
    title: "Accessibility Engineer, Games",
    location: "Remote",
    workplace: "remote",
    truth: "ruled_out",
    placeSentences: ["You live in the United States; we can't hire anywhere else."],
    passages: [
      { section: "What you bring", text: "- You have shipped input remapping, subtitles or screen-reader support in a game.\n- You test with disabled players.\n- You live in the United States; we can't hire anywhere else." },
      { section: "What you will own", text: "- The accessibility options of two console titles, from design to certification." },
    ],
  },
  {
    company: "Marrowstone Play",
    title: "Gameplay Engineer, Unity",
    location: "Remote – US residents only",
    workplace: "remote",
    truth: "ruled_out",
    placeSentences: [],
    passages: [
      { section: "Requirements", text: "- Four or more years with Unity and C#.\n- Experience with analytics events and A/B tests in a live game.\n- You have worked with a design team on level tools." },
    ],
  },
  {
    company: "Fennel & Rook",
    title: "Tools Programmer",
    location: null,
    workplace: null,
    truth: "not_stated",
    placeSentences: [],
    passages: [
      { section: "Must have", text: "- C# and Unity editor scripting.\n- Perforce or Git in a team of ten or more.\n- Experience running a build farm with Jenkins." },
    ],
  },
  {
    company: "Paper Kestrel",
    title: "Unity Developer",
    location: "Remote",
    workplace: "remote",
    truth: "not_stated",
    placeSentences: ["You already have the right to work in Canada."],
    passages: [
      { section: "About you", text: "- You have shipped a free-to-play mobile game in Unity.\n- You know how to instrument a shop screen and read the results.\n- You already have the right to work in Canada." },
    ],
  },
  {
    company: "Nordlicht Spielwerk",
    title: "Engine Programmer",
    location: "Berlin, Germany",
    workplace: "hybrid",
    truth: "elsewhere",
    placeSentences: ["We work from our Berlin office three days a week."],
    passages: [
      { section: "What we expect", text: "- Modern C++ and a feel for frame budgets.\n- Experience writing a renderer with Vulkan or DirectX 12.\n- We work from our Berlin office three days a week." },
    ],
  },
];

const idOf = (i: number) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`;

function cardOf(ad: PlaceAd, i: number): JobCard {
  const url = `https://jobs.example.test/${i + 1}`;
  const chunks = ad.passages.map((p, k) => ({
    id: (i + 1) * 10 + k,
    section: p.section,
    heading: `${ad.company} — ${ad.title} › ${p.section}`,
    text: p.text,
    vectorRank: null,
    textRank: k + 1,
    score: 1 / (61 + k),
  }));
  return {
    jobId: idOf(i),
    title: ad.title,
    company: { slug: `place-${i + 1}`, name: ad.company },
    location: ad.location,
    copies: [{ jobId: idOf(i), location: ad.location, jobUrl: url, publishedAt: null, applyUrl: `${url}/apply` }],
    workplace: ad.workplace,
    salary: { published: null, minEur: null, maxEur: null },
    publishedAt: null,
    jobUrl: url,
    applyUrl: `${url}/apply`,
    employmentType: "FullTime",
    function: "engineering",
    seniority: null,
    department: null,
    countries: [],
    regions: [],
    bestChunk: chunks[0]!,
    matchedChunks: chunks,
    vectorRank: null,
    textRank: i + 1,
    score: 1 / (61 + i),
    chunksMatched: chunks.length,
    chunksTotal: chunks.length + 1,
  };
}

export const placeCards = (): JobCard[] => PLACE_ADS.map(cardOf);

/** The jobs as the match sends them when each of its three searches returns placeCards(). */
export const placeJobs = (): MatchJob[] => fuseJobs([placeCards(), placeCards(), placeCards()]);
