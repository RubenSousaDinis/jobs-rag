// What the match page says about where the visitor can work from: the control, the line above the
// results, and the notice when a place left no jobs. PR 10r (#103, PRD 009). The other sentences
// are in words.ts.
//
// PRD 009's words, except where a match can't back them up (lesson 10q: open by tag is not open):
//   - "jobs open to people in Portugal" → what the ads list,
//   - "takes people in Portugal" → the same,
//   - Worldwide → "a word like “anywhere”": "Anywhere in Iberia" is kept too, and "US - Anywhere"
//     in a row stored before PR 2d,
//   - "your CV doesn't say where you live" → "clearly": the CV may name two places.
//
// Browser-safe: pure modules only (ad-places.test.ts walks the imports).

import { countryWords, isCountryPlace, REGION_WORDS, type CountryPlace, type UsedPlace } from "./ad-places";
import { MATCHES_A_DAY, noJobsNotice, type MatchNotice, type NoticeContext, type Removed } from "./words";

export const ANYWHERE_LABEL = "Anywhere, I’d relocate";

export const PLACE_WORDS = {
  legend: "Where you can work from",
  cv: "Read it from my CV",
  country: "A country",
  anywhere: ANYWHERE_LABEL,
  countryLabel: "Country",
  countryPlaceholder: "Type to find a country",
  listLabel: "Countries",
  noneFound: "No country has that name.",
  found: (k: number) => (k === 0 ? "No country has that name." : `${k} ${k === 1 ? "country" : "countries"} in the list.`),
  needsCountry: "Pick a country from the list, or choose another option.",
  /** At the top of the control while a country or region filter is on. */
  filtersWin: "A country or region filter is on, below. It wins over this choice.",
  change: "Change where you can work from",
  pick: "Pick a country",
  lookAnywhere: "Look anywhere instead",
  liveAnywhere: `Set to “${ANYWHERE_LABEL}”. Nothing is sent until you press Match my CV.`,
  /** On a card whose location names no place. Only the location was read here, not the ad's text. */
  unplaced: "The ad’s location doesn’t say which countries.",
  main: "Main location in the ad:",
} as const;

/** Do the filters limit the place? They then win over the control (`decidePlace`, place.ts). */
export const hasPlaceFilters = (f: { countries: readonly string[]; regions: readonly string[] }): boolean => f.countries.length + f.regions.length > 0;

const TAKES_THE = /^(?:United |Netherlands$|Philippines$|Bahamas$|Maldives$|Seychelles$|Comoros$)|Islands$/;
/** "Portugal", "the United Kingdom". */
const nameOf = (code: string): string => {
  const name = countryWords(code) ?? code;
  return TAKES_THE.test(name) ? `the ${name}` : name;
};
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const YOURS = "your CV";
const originOf = (p: CountryPlace, cv: string) => (p.from === "cv" ? `${capital(nameOf(p.country))} was read from ${cv}.` : `${capital(nameOf(p.country))} is the country you picked.`);

/** Said only when the search confirmed it: an older search service leaves these ads out. */
const unplaced = (included: boolean) => (included ? " Remote jobs whose ads give no country this site can read are included too." : "");

/** Which place a match used and why. `cv`: "your CV", or the example's own words. */
export function placeSentence(p: UsedPlace, cv: string = YOURS): string {
  switch (p.from) {
    case "cv":
    case "choice":
      return `Jobs whose ads list ${nameOf(p.country)}, a region that includes it, or a word like “anywhere”, which an ad may limit to other places. ${originOf(p, cv)}${unplaced(p.unplacedIncluded)}`;
    case "filters":
      return `Jobs that passed the country and region filters set by hand: ${[...p.countries.map(nameOf), ...p.regions.map((r) => REGION_WORDS[r])].join(", ")}. Those filters win over “${PLACE_WORDS.legend}”.${unplaced(p.unplacedIncluded)}`;
    case "anywhere":
      return `Jobs in any country, because you chose “${ANYWHERE_LABEL}”.`;
    case "no_country":
      return cv === YOURS
        ? "Your CV doesn’t say clearly where you live, so these jobs can be anywhere. Pick a country to narrow them."
        : `${capital(cv)} doesn’t say clearly where the person lives, so these jobs can be anywhere.`;
  }
}

/**
 * No job, and the place has something to say about it: it limited the search, or the CV gave none.
 * Null otherwise: `noJobsNotice` has the words.
 */
export function noJobsInPlaceNotice(p: UsedPlace | undefined, filtered: boolean, wordsOnly: boolean, removed: Removed, ctx: NoticeContext): MatchNotice | null {
  if (p?.from === "no_country") {
    const base = noJobsNotice(filtered, wordsOnly, removed, ctx);
    return { ...base, sentence: `${base.sentence} Your CV doesn’t say clearly where you live, so no country limited the search.` };
  }
  if (!isCountryPlace(p)) return null;
  const country = nameOf(p.country);
  const counted = ctx.counted ? `so this attempt counted as one of today’s ${MATCHES_A_DAY}.` : "but this did not use one of your matches.";
  return {
    ...noJobsNotice(filtered, wordsOnly, removed, ctx),
    heading: filtered ? `No open job close to your CV lists ${country} and passes your filters.` : `No open job close to your CV lists ${country} or a wider area that includes it.`,
    sentence:
      `The three searches drafted from your CV found nothing there, so there was nothing for the second model to read. ${originOf(p, YOURS)} The first model had already read your CV, ${counted} ` +
      `You can look anywhere, or pick another country${filtered ? ", or switch a filter off" : ""}: nothing is sent until you press Match my CV, and a new match can use another of today’s ${MATCHES_A_DAY}.` +
      (wordsOnly ? " Search by meaning was unavailable, so the jobs were looked for by word matching only." : ""),
  };
}
