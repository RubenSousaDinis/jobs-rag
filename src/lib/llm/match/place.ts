// Where the person can work from: decided once, here, and used by the search, the model and the
// outcome. PR 10q (#102, PRD 009), lesson 10q.
//
//   country or region filters set by hand ─ win
//   else a country the visitor picked
//   else the country the CV says they live in ─ or none
//   "anywhere", or no country in the CV ─ no location filter
//
// A request without `place` never gets here: it matches as it did before this file existed.
//
// The CV's country is text a model read from an untrusted document. It is a value of this repo's
// closed country list or it is nothing (`knownCountry`, the check the search filters use), so what
// reaches the search service and the prompt is one of ~250 codes, never words from the CV.

import { COUNTRY_NAMES } from "../../normalise/countries";
import { REGIONS, type Region } from "../../normalise/enums";
import { countriesInText, regionsInText } from "../../normalise/location";
import { expandLocationFilter, passesLocation, regionsContaining } from "../../normalise/regions";
import { hasFilters, knownCountry, knownRegion } from "../../rag/filters";
import type { VisitorFilters } from "./retrieve";
import type { PlaceRequest } from "./wire";

export type { PlaceRequest } from "./wire";

/** The one value. `countries` and `regions` hold only closed-list values, never both empty. */
export type WorkPlace =
  | { from: "filters"; countries: string[]; regions: Region[] }
  | { from: "choice" | "cv"; country: string }
  | { from: "anywhere" }
  /** The CV was asked and names no one country the person lives in. */
  | { from: "no_country" };

/** `cvCountry`: already checked against the closed list (profile.ts). */
export function decidePlace(request: PlaceRequest, filters: VisitorFilters | undefined, cvCountry: string | null): WorkPlace {
  const countries = unique((filters?.countries ?? []).flatMap((c) => knownCountry(c) ?? []));
  const regions = unique((filters?.regions ?? []).flatMap((r) => knownRegion(r) ?? []));
  if (countries.length || regions.length) return { from: "filters", countries, regions };
  if (request.from === "country") return { from: "choice", country: request.country };
  if (request.from === "anywhere") return { from: "anywhere" };
  return cvCountry === null ? { from: "no_country" } : { from: "cv", country: cvCountry };
}

const unique = <T>(xs: T[]): T[] => [...new Set(xs)];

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

/**
 * The visitor's filters with the place in them. `includeUnknownLocation` (PR 5ag) keeps the remote
 * ads with no place tag; a service older than it ignores the flag, which the result shows
 * (retrieve.ts, `unplacedIncluded`).
 */
export function filtersFor(place: WorkPlace, filters: VisitorFilters | undefined): VisitorFilters | undefined {
  const limits = limitsOf(place);
  return limits ? { ...filters, ...limits, includeUnknownLocation: true } : filters;
}

/** True when the visitor set any filter that narrows: an empty result may then be its doing. */
export function narrowsByHand(filters: VisitorFilters | undefined): boolean {
  if (!filters) return false;
  const list = (v: readonly string[] | undefined) => [...(v ?? [])];
  return hasFilters({
    workplace: list(filters.workplace),
    countries: list(filters.countries),
    regions: list(filters.regions),
    functions: list(filters.functions),
    seniority: list(filters.seniority),
    employmentTypes: list(filters.employmentTypes),
    companies: list(filters.companies),
    salaryMinEur: filters.salaryMinEur ?? null,
    postedWithinDays: filters.postedWithinDays ?? null,
  });
}

// ---- the places of an ad, in words ----

const REGION_WORDS: Readonly<Record<Region, string>> = {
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
const countryWords = (code: string): string | null => COUNTRY_NAMES[code] ?? null;
const regionWords = (region: string): string | null => {
  const known = knownRegion(region);
  return known ? REGION_WORDS[known] : null;
};

interface Tagged {
  location: string;
  countries?: readonly string[];
  regions?: readonly string[];
}

/**
 * "Anywhere in France" is not anywhere: the normaliser reads the first word and tags the job
 * Worldwide, which passes every location filter. 69 of the pilot's 89 Worldwide jobs are this. The
 * stored tags can only change on the search server, so the match drops the misread tag here.
 */
const ANYWHERE_IN_A_PLACE = /\banywhere\s+(?:in|within|across)\s+(?!the\s+world\b)/i;
const regionsOf = (card: Tagged): readonly string[] => (ANYWHERE_IN_A_PLACE.test(card.location) ? (card.regions ?? []).filter((r) => r !== "Worldwide") : (card.regions ?? []));

/** False for a card that passed the location filter only by that misread tag. */
export function stillOpen(card: Tagged, place: WorkPlace | null): boolean {
  const limits = place && limitsOf(place);
  const regions = regionsOf(card);
  if (!limits || regions.length === (card.regions ?? []).length) return true;
  return passesLocation({ countries: card.countries ?? [], regions }, expandLocationFilter(limits.countries, limits.regions));
}

/** Places named in the facts sentence before the rest is only counted. */
export const MAX_PLACES_NAMED = 10;

/**
 * Every place the ad lists, as words, or [] when its location text already names them all. Secondary
 * locations are stored as countries and regions only, so this is all there is to say about them. The
 * person's own country comes first, then the places that contain it, so cutting the list never
 * drops them.
 */
export function listedPlaces(card: Tagged, place: WorkPlace | null): string[] {
  const named = new Set([...countriesInText(card.location).map(countryWords), ...regionsInText(card.location).map(regionWords)]);
  const limits = place && limitsOf(place);
  const open = limits && expandLocationFilter(limits.countries, limits.regions);
  const tags = [
    ...(card.countries ?? []).map((c) => ({ words: countryWords(c), rank: limits?.countries.includes(c) ? 0 : open?.countries.includes(c) ? 1 : 2 })),
    ...regionsOf(card).map((r) => ({ words: regionWords(r), rank: open?.regions.includes(r) ? 1 : 2 })),
  ];
  // Stable: inside a rank the ad's own order stays.
  const words = unique(tags.sort((a, b) => a.rank - b.rank).flatMap((t) => t.words ?? []));
  return words.every((w) => named.has(w)) ? [] : words;
}

// ---- the place, in words for the model ----

const either = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs.at(-1)}`);

/**
 * The line that tells the model where the person can work from. Every word is this repo's: the
 * country's name and the region table the search filter uses, so the model needn't recall whether the
 * United Kingdom is in the EU. Null when there is no such line (no country in the CV).
 */
export function placeLine(place: WorkPlace): string | null {
  if (place.from === "no_country") return null;
  if (place.from === "anywhere") return "Where the person can work from: anywhere. They would move to another country for a job.";
  const { countries, regions } = limitsOf(place)!;
  const out = [`Where the person can work from: ${either([...countries.map((c) => countryWords(c)!), ...regions.map((r) => REGION_WORDS[r])])}.`];
  for (const c of countries) {
    const name = countryWords(c)!;
    const inside = regionsContaining(c).filter((r) => REGION_WORDS[r] !== name);
    const outside = REGIONS.filter((r) => r !== "Worldwide" && !inside.includes(r) && REGION_WORDS[r] !== name);
    out.push(`${name} is ${inside.length ? `in ${inside.map((r) => REGION_WORDS[r]).join(", ")}; it is ` : ""}not in ${either(outside.map((r) => REGION_WORDS[r]))}.`);
  }
  return out.join(" ");
}
