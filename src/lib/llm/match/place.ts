// Where the person can work from: decided once, here, and used by the search, the model and the
// outcome. PR 10q (#102, PRD 009), lesson 10q.
//
//   country or region filters set by hand ─ win
//   else a country the visitor picked
//   else the country the CV says they live in ─ or none
//   "anywhere", or no country in the CV ─ no location filter
//
// A request without `place` has no such value: no location filter of ours, no residence passages, and
// the same rules for the model as before. Two things did change for it: the facts sentence names every
// place the ad lists (`listedPlaces`), and the profile has the CV's country.
//
// The CV's country is text a model read from an untrusted document. It is a value of this repo's
// closed country list or it is nothing (`knownCountry`, the check the search filters use), so what
// reaches the search service and the prompt is one of ~250 codes, never words from the CV.

import { REGIONS } from "../../normalise/enums";
import { countryCode, normaliseText, regionByName } from "../../normalise/location";
import { expandLocationFilter, passesLocation, REGION_COUNTRIES, regionsAreComplete, regionsContaining, territoryOf } from "../../normalise/regions";
import { hasFilters, knownCountry, knownRegion } from "../../rag/filters";
import { countryWords, limitsOf, namesNoPlace, REGION_WORDS, regionsOf, saysAnywhere, worldwideUnclear, type PlaceLimits, type Tagged, type WorkPlace } from "./ad-places";
import type { VisitorFilters } from "./retrieve";
import type { PlaceRequest } from "./wire";

export type { PlaceRequest } from "./wire";
export { limitsOf, listedPlaces, MAX_PLACES_NAMED, worldwideUnclear, type PlaceLimits, type WorkPlace } from "./ad-places";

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

// ---- an ad that says "Anywhere in X" (why: ad-places.ts) ----

const ANYWHERE_IN = /\banywhere\s+(?:in|within|inside|across|throughout)\b/gi;

/** The countries and regions of one phrase that is nothing but a place this repo knows, or null. */
function knownPlace(phrase: string): PlaceLimits | null {
  const name = normaliseText(phrase).replace(/^the /, "");
  const country = countryCode(name);
  // Georgia is also a US state, and Jersey also what people call New Jersey.
  if (country) return { countries: country === "GE" || country === "JE" ? [country, "US"] : [country], regions: [] };
  // "Asia" is tagged APAC, which leaves out the Gulf: too narrow to say who it excludes.
  const region = name === "asia" ? null : regionByName(name);
  return region && region !== "Worldwide" ? { countries: [], regions: [region] } : null;
}

/** Every place "Anywhere in X, Y or Z" is limited to, or null when it isn't that or one is unknown. */
function anywhereIn(location: string): PlaceLimits | null {
  if (location.search(ANYWHERE_IN) < 0) return null;
  const out: PlaceLimits = { countries: [], regions: [] };
  for (const part of location.replace(ANYWHERE_IN, ",").split(/[,()[\]|;/\n•]| or /)) {
    // Whole first, so "Bosnia and Herzegovina" and "Guinea-Bissau" are one place.
    const whole = knownPlace(part);
    for (const phrase of whole ? [part] : part.split(/ and |&|\p{Dash}/u)) {
      if (namesNoPlace(phrase) && !saysAnywhere(phrase)) continue;
      const known = knownPlace(phrase);
      if (!known) return null;
      out.countries.push(...known.countries);
      out.regions.push(...known.regions);
    }
  }
  return out.countries.length || out.regions.length ? out : null;
}

/** True when no place in `x` includes, or is in, where the person can work from, as far as the table can tell. */
function shutsOut(x: PlaceLimits, person: PlaceLimits): boolean {
  if (x.regions.length && person.countries.some((c) => !regionsAreComplete(c) && territoryOf(c) === null)) return false;
  const members = (p: PlaceLimits) => [...p.countries, ...p.regions.flatMap((r) => REGION_COUNTRIES[r])];
  // A territory counts as its country too: "Anywhere in France" may well take someone in Réunion.
  const theirs = new Set(members(person).flatMap((c) => [c, territoryOf(c) ?? c]));
  return !members(x).some((c) => theirs.has(c));
}

/** False for a card that passed the location filter only by a tag read from "Anywhere in X", X elsewhere. */
export function stillOpen(card: Tagged, place: WorkPlace | null): boolean {
  const limits = place && limitsOf(place);
  if (!limits || !worldwideUnclear(card)) return true;
  const x = anywhereIn(card.location);
  if (!x || !shutsOut(x, limits)) return true;
  return passesLocation({ countries: card.countries ?? [], regions: regionsOf(card) }, expandLocationFilter(limits.countries, limits.regions));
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
    const isIn = inside.length ? `in ${inside.map((r) => REGION_WORDS[r]).join(", ")}` : "";
    // What the table can't tell isn't said: to the model a wrong "not in the United States" is a fact.
    if (!regionsAreComplete(c)) {
      if (isIn) out.push(`${name} is ${isIn}.`);
      continue;
    }
    const outside = REGIONS.filter((r) => r !== "Worldwide" && !inside.includes(r) && REGION_WORDS[r] !== name);
    out.push(`${name} is ${isIn ? `${isIn}; it is ` : ""}not in ${either(outside.map((r) => REGION_WORDS[r]))}.`);
  }
  return out.join(" ");
}
