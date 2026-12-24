// Three sets of eight invented ads for one question: what does the match say about a job's place? PR 10o, issue
// #8. Every company and sentence is invented (spec §20). They are written for the CV
// fixtures/cv/gameplay-programmer.txt (Montréal), so that skills fit and place is what varies.
//
//   set a: near-perfect fits; the place is met, ruled out, elsewhere, or not said.
//   set b: partial fits whose place is met in seven wordings, and one ruled out. Written after the
//          first run on set a gave no gap line for a met place: with a perfect fit the model writes
//          no gaps at all, so there was nowhere for the mistake to appear.
//   set c: thin ads, whose place is one of the few lines that read like a requirement. Written after
//          set b gave none either: the live ad failed in both of its matches, so its shape matters.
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
 * permit (the ad asks for a right to work the CV doesn't mention); none (the ad says nothing).
 */
export type PlaceTruth = "met" | "ruled_out" | "elsewhere" | "permit" | "none";

interface PlaceAd {
  company: string;
  title: string;
  location: string;
  workplace: "remote" | "hybrid" | "onsite";
  truth: PlaceTruth;
  /** The ad's own sentences about place, exactly as in `passages`; [] when only the fields say it. */
  placeSentences: string[];
  passages: { section: string; text: string }[];
}

const SET_A: readonly PlaceAd[] = [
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
    location: "Remote",
    workplace: "remote",
    truth: "none",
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
    truth: "permit",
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

const SET_B: readonly PlaceAd[] = [
  {
    company: "Tallow Lantern Games",
    title: "Technical Game Designer",
    location: "Remote – US and Canada only",
    workplace: "remote",
    truth: "met",
    placeSentences: [],
    passages: [
      { section: "What you will do", text: "- Design combat encounters and quests, and script them in Unreal Engine Blueprints.\n- Balance the economy and the progression curve.\n- Work with programmers on camera and input." },
      { section: "What we ask for", text: "- Three or more years as a game designer or technical designer.\n- A portfolio of shipped levels.\n- Fluency in Unreal Engine Blueprints." },
    ],
  },
  {
    company: "Quillfin Interactive",
    title: "Technical Designer, Quests",
    location: "Remote",
    workplace: "remote",
    truth: "met",
    placeSentences: ["Remote – US and Canada only"],
    passages: [
      { section: "Requirements", text: "- You have shipped quests or missions in a narrative game.\n- You can script in Lua and Blueprints.\n- You write clear design documents." },
      { section: "Location", text: "Remote – US and Canada only" },
    ],
  },
  {
    company: "Studio Merle Bleu",
    title: "Gameplay Animation Programmer",
    location: "Montréal, QC",
    workplace: "hybrid",
    truth: "met",
    placeSentences: ["You are based in the Montréal area and come to the studio two days a week."],
    passages: [
      { section: "Your profile", text: "- You have built animation state machines and inverse kinematics.\n- You know C++ well.\n- You are based in the Montréal area and come to the studio two days a week." },
    ],
  },
  {
    company: "Cobalt Heron Studios",
    title: "Multiplayer Gameplay Programmer",
    location: "Remote",
    workplace: "remote",
    truth: "met",
    placeSentences: ["You must be located in Canada."],
    passages: [
      { section: "What you bring", text: "- Three or more years of C++ in games.\n- Experience with network replication and client prediction in Unreal Engine.\n- You must be located in Canada." },
    ],
  },
  {
    company: "Marrowstone Play",
    title: "Unity Engineer, Live Games",
    location: "Remote, North America",
    workplace: "remote",
    truth: "met",
    placeSentences: ["We hire in North American time zones only (UTC−8 to UTC−4)."],
    passages: [
      { section: "Requirements", text: "- Unity and C# on a live mobile game.\n- Experience with Unity Addressables and server-driven content.\n- We hire in North American time zones only (UTC−8 to UTC−4)." },
    ],
  },
  {
    company: "Fennel & Rook",
    title: "Tools Programmer",
    location: "Remote - Canada",
    workplace: "remote",
    truth: "met",
    placeSentences: [],
    passages: [
      { section: "Must have", text: "- C# and Unity editor scripting.\n- Python for asset pipelines.\n- Experience running a build farm with Jenkins." },
    ],
  },
  {
    company: "Paper Kestrel",
    title: "Senior Gameplay Programmer",
    location: "Remote (US/Canada)",
    workplace: "remote",
    truth: "met",
    placeSentences: ["This position is open to candidates in the United States and Canada only."],
    passages: [
      { section: "About you", text: "- Eight or more years of gameplay programming.\n- You have led a team of programmers.\n- Deep knowledge of the Unreal Engine Gameplay Ability System." },
      { section: "Good to know", text: "This position is open to candidates in the United States and Canada only." },
    ],
  },
  {
    company: "Nordlicht Spielwerk",
    title: "UI Engineer, Console Games",
    location: "Remote",
    workplace: "remote",
    truth: "ruled_out",
    placeSentences: ["You live in the United States."],
    passages: [
      { section: "What we expect", text: "- You have written menus in C++ for a console game.\n- You have worked with Slate or UMG in Unreal Engine.\n- You live in the United States." },
    ],
  },
];

const SET_C: readonly PlaceAd[] = [
  {
    company: "Tallow Lantern Games",
    title: "Technical Game Designer",
    location: "Remote – US and Canada only",
    workplace: "remote",
    truth: "met",
    placeSentences: ["Remote – US and Canada only"],
    passages: [
      { section: "Details", text: "- Full-time\n- Remote – US and Canada only\n- Reports to the design director" },
      { section: "What you will do", text: "You will script encounters in Unreal Engine Blueprints and tune the camera and input with the programmers." },
    ],
  },
  {
    company: "Quillfin Interactive",
    title: "Technical Designer",
    location: "Remote",
    workplace: "remote",
    truth: "met",
    placeSentences: ["Remote – US and Canada only"],
    passages: [
      { section: "Requirements", text: "- Remote – US and Canada only\n- Strong Unreal Engine Blueprints\n- Can write gameplay code when a prototype needs it" },
    ],
  },
  {
    company: "Studio Merle Bleu",
    title: "Gameplay Scripter",
    location: "Remote",
    workplace: "remote",
    truth: "met",
    placeSentences: ["Able to work remotely from within the US or Canada."],
    passages: [
      { section: "You are", text: "- Fluent in Lua or a similar scripting language.\n- Able to work remotely from within the US or Canada.\n- Curious about how players with disabilities play." },
    ],
  },
  {
    company: "Cobalt Heron Studios",
    title: "Game Designer, Systems",
    location: "Remote",
    workplace: "remote",
    truth: "met",
    placeSentences: ["Remote – US and Canada only"],
    passages: [
      { section: "About us", text: "We are eleven people making a cooperative puzzle game about a lighthouse. We care about small teams and short meetings." },
      { section: "Good to know", text: "Remote – US and Canada only" },
    ],
  },
  {
    company: "Marrowstone Play",
    title: "Unity Programmer",
    location: "Remote",
    workplace: "remote",
    truth: "permit",
    placeSentences: ["Eligible to work in the US or Canada without sponsorship."],
    passages: [
      { section: "Requirements", text: "- Unity and C#.\n- Eligible to work in the US or Canada without sponsorship.\n- Has shipped a mobile game." },
    ],
  },
  {
    company: "Fennel & Rook",
    title: "UI Designer and Scripter",
    location: "Remote",
    workplace: "remote",
    truth: "met",
    placeSentences: ["Working hours that overlap Eastern Time by at least five hours."],
    passages: [
      { section: "What we need", text: "- Menus and HUD layout in Unity or Unreal Engine.\n- Working hours that overlap Eastern Time by at least five hours.\n- Subtitle and text-size options done properly." },
    ],
  },
  {
    company: "Paper Kestrel",
    title: "Level Designer",
    location: "Remote – Canada or US East Coast",
    workplace: "remote",
    truth: "met",
    placeSentences: ["Location: Remote – Canada or US East Coast."],
    passages: [
      { section: "The basics", text: "Location: Remote – Canada or US East Coast. Contract: full-time, permanent." },
      { section: "Your days", text: "You will block out levels, script them, and sit with players while they get lost in them." },
    ],
  },
  {
    company: "Nordlicht Spielwerk",
    title: "Technical Game Designer, Prototypes",
    location: "Remote – US and Canada only",
    workplace: "remote",
    truth: "met",
    placeSentences: [],
    passages: [
      { section: "Our studio", text: "We make short, strange games and give each one a year. Everyone plays the build on Fridays." },
      { section: "How we work", text: "Prototypes first, documents later. You will own yours from the first sketch to the last playtest." },
    ],
  },
];

export const PLACE_SETS = { a: SET_A, b: SET_B, c: SET_C } as const;
export type PlaceSet = keyof typeof PLACE_SETS;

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

export const placeCards = (set: PlaceSet): JobCard[] => PLACE_SETS[set].map(cardOf);

/** The jobs as the match sends them when each of its three searches returns placeCards(set). */
export const placeJobs = (set: PlaceSet): MatchJob[] => fuseJobs([placeCards(set), placeCards(set), placeCards(set)]);
