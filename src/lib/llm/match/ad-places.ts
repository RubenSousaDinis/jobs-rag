// The places an ad lists, in words, and the place a match used: what the server and the match page
// share. Split out of place.ts in PR 10r (#103), because that file reaches the search filters and
// through them `node:crypto` and the embedding client. Two things changed in the move: a region is
// checked against `REGION_WORDS` here, not with the filters' `knownRegion` (the same closed list), and
// `listedPlaces` got its ranking from `rankedPlaces`, which the page also uses for a copy's location.
//
// Browser-safe: pure modules only (ad-places.test.ts walks the imports).

import { COUNTRY_NAMES } from "../../normalise/countries";
import type { Region } from "../../normalise/enums";
import { countriesInText, normaliseText, regionsInText } from "../../normalise/location";
import { expandLocationFilter } from "../../normalise/regions";
import type { WireOutcome } from "./wire";

const unique = <T>(xs: T[]): T[] => [...new Set(xs)];

/** The one value. `countries` and `regions` hold only closed-list values, never both empty. */
export type WorkPlace =
  | { from: "filters"; countries: string[]; regions: Region[] }
  | { from: "choice" | "cv"; country: string }
  | { from: "anywhere" }
  /** The CV was asked and names no one country the person lives in. */
  | { from: "no_country" };

/** The same value as the browser gets it, on an outcome (wire.ts). */
export type UsedPlace = NonNullable<Extract<WireOutcome, { status: "matched" }>["place"]>;
export type CountryPlace = Extract<UsedPlace, { country: string }>;

/** One country, from the CV or the control, limited the search: not a filter, and not "anywhere". */
export const isCountryPlace = (p: UsedPlace | null | undefined): p is CountryPlace => p?.from === "cv" || p?.from === "choice";

export interface PlaceLimits {
  countries: string[];
  regions: Region[];
}

/** The countries and regions the search is limited to, or null when it isn't. */
export function limitsOf(place: WorkPlace): PlaceLimits | null {
  switch (place.from) {
    case "filters":
      return { countries: place.countries, regions: place.regions };
    case "choice":
    case "cv":
      return { countries: [place.country], regions: [] };
    case "anywhere":
    case "no_country":
      return null;
  }
}

// ---- the places of an ad, in words ----

export const REGION_WORDS: Readonly<Record<Region, string>> = {
  EU: "the European Union",
  Europe: "Europe",
  EMEA: "EMEA (Europe, the Middle East and Africa)",
  UK: "United Kingdom",
  US: "United States",
  Americas: "the Americas",
  APAC: "Asia-Pacific (APAC)",
  Worldwide: "anywhere in the world",
};

/** A tag as words, or null for one this version doesn't know (the service can be newer). */
export const countryWords = (code: string): string | null => COUNTRY_NAMES[code] ?? null;
export const regionWords = (region: string): string | null => {
  return Object.hasOwn(REGION_WORDS, region) ? REGION_WORDS[region as Region] : null;
};

export interface Tagged {
  location: string;
  countries?: readonly string[];
  regions?: readonly string[];
}

// The normaliser tags a location Worldwide for one word, "anywhere", "global" or "worldwide", whatever
// stands beside it: "Anywhere in France", "US - Anywhere", "Global HQ, New York, NY" (69 of the
// pilot's 89 Worldwide jobs are the first kind; lesson 10q has the query). The tag passes every
// location filter and can only be corrected on the search server, so the match reads the text again:
//   - the tag settles nothing unless a location really says anywhere (`worldwideUnclear`), and
//   - a job is dropped only when its text says "anywhere in X", every place in X is one this repo
//     knows, and none of them includes the person (`stillOpen`, place.ts). X unknown ("Iberia",
//     "Lisbon", "your own time zone"): the job stays, and the model judges.
// What a card can't show: only its first location comes as text, the others as tags. So "Anywhere in
// France" beside a second location that really is "Worldwide" looks the same as without it, and is
// dropped. Telling them apart needs each location's text from the search service.

/** Several places in one text: "London, UK | Anywhere". As the normaliser splits them. */
const PLACES_APART = /[|;/\n•]| or /;
/** Words that name no place. A place made only of them, one of them a world word, is anywhere. */
const NO_PLACE = new Set("anywhere worldwide global globally world globe the in within across around whole entire remote remotely fully 100 hybrid work working from home based only first and any location flexible".split(" "));
export const namesNoPlace = (text: string) => normaliseText(text).split(" ").every((w) => w === "" || NO_PLACE.has(w));
export const saysAnywhere = (text: string) => /\b(?:anywhere|worldwide|global|globally|world|globe)\b/.test(normaliseText(text));

/** True when the card has a Worldwide tag that no location it shows bears out. */
export function worldwideUnclear(card: Tagged): boolean {
  const regions = card.regions ?? [];
  if (!regions.includes("Worldwide")) return false;
  if (saysAnywhere(card.location)) return !card.location.split(PLACES_APART).some((p) => saysAnywhere(p) && namesNoPlace(p));
  // The tag comes from a location the card has no text for. With no other tag to narrow it, take it.
  return !(namesNoPlace(card.location) && regions.length === 1 && !card.countries?.length);
}

export const regionsOf = (card: Tagged): readonly string[] => (worldwideUnclear(card) ? (card.regions ?? []).filter((r) => r !== "Worldwide") : (card.regions ?? []));

/** Places named in the facts sentence before the rest is only counted. */
export const MAX_PLACES_NAMED = 10;

/** 0: the person's own country. 1: a place inside or around it. 2: any other. */
type Rank = 0 | 1 | 2;

/** The places of a card's tags, as words, the person's first; inside a rank the ad's own order stays. */
function rankedPlaces(card: Tagged, place: WorkPlace | null): { words: string; rank: Rank }[] {
  const limits = place && limitsOf(place);
  const open = limits && expandLocationFilter(limits.countries, limits.regions);
  const tags: { words: string | null; rank: Rank }[] = [
    ...(card.countries ?? []).map((c) => ({ words: countryWords(c), rank: limits?.countries.includes(c) ? 0 : open?.countries.includes(c) ? 1 : 2 }) as const),
    ...regionsOf(card).map((r) => ({ words: regionWords(r), rank: open?.regions.includes(r) ? 1 : 2 }) as const),
  ];
  return tags.sort((a, b) => a.rank - b.rank).flatMap((t) => (t.words === null ? [] : [{ words: t.words, rank: t.rank }]));
}

/** How close to the person a card's nearest place is. */
export const nearestRank = (card: Tagged, place: WorkPlace | null): Rank => rankedPlaces(card, place)[0]?.rank ?? 2;

/** The same for a location that comes as text alone, a copy's. A town without its country is a 2. */
export const textRank = (location: string, place: WorkPlace | null): Rank => nearestRank({ location, countries: countriesInText(location), regions: regionsInText(location) }, place);

/**
 * Every place the ad lists, as words, or [] when its location text already names them all. Secondary
 * locations are stored as countries and regions only, so this is all there is to say about them. The
 * person's own country comes first, then the places that contain it, so cutting the list never
 * drops them.
 */
export function listedPlaces(card: Tagged, place: WorkPlace | null): string[] {
  const named = new Set([...countriesInText(card.location).map(countryWords), ...regionsInText(card.location).map(regionWords)]);
  const words = unique(rankedPlaces(card, place).map((t) => t.words));
  return words.every((w) => named.has(w)) ? [] : words;
}
