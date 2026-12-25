// Does a location that says "anywhere", "worldwide" or "global" mean the whole world? PR 2d (#117),
// lesson 2d. A job with the Worldwide tag passes every location filter, so "Anywhere in France" must
// not get it.
//
// THE RULE. A location with one of those words gets the tag, unless the WHOLE text is one of these
// shapes and every place in it is one this repo knows:
//
//   anywhere [in | within | across] <places>      "Anywhere in France, Spain or the UK", "Anywhere US"
//   anywhere (<places>)                           "Anywhere (US)"
//   <one place> - anywhere, <one place> (anywhere)  "US - Anywhere", "South America (anywhere)"
//   anywhere, <one place>                         "Anywhere, Canada"
//   global | worldwide  HQ | headquarters | office  <places>   "Global HQ, New York, NY"
//
// "Remote" ("fully remote", "100% remote") may stand in front of the first three and after the first
// two. After "in" and after an office, the places may also be one town and its state or country:
// "Anywhere in Austin, TX".
//
// Anything else keeps the tag: a word or a symbol that is no part of a shape, a place the tables don't
// have, a list with the world in it. So there is no list of words that cancel a limit ("except",
// "hours", "first", "hybrid"), which would never be complete. In doubt the tag stays, because the two
// mistakes don't cost the same: a wrong tag shows a job to one person too many, a missing one hides it
// from everyone who filters.
//
// To add a shape, ask what else a person could mean by it. "US, Anywhere", "Anywhere - US" and "UK -
// remote anywhere" are left out because they can list two options.
//
// location.ts and this file import each other. That is safe while neither calls the other at load time.
//
// Browser-safe: the match page loads it.

import type { Region } from "./enums";
import { countryCode, clearPostalCode, normaliseText, regionByName, regionsInText, type LocationTags } from "./location";

const WORLD_WORD = /\b(?:anywhere|worldwide|global|globally|world|globe)\b/;
/** True when the text has a word for the whole world, whatever stands beside it. */
export const saysAnywhere = (text: string): boolean => WORLD_WORD.test(normaliseText(text));

/** Words that name no place. A place made only of them, one of them a world word, is anywhere. */
const NO_PLACE = new Set("anywhere worldwide global globally world globe the in within across around whole entire remote remotely fully 100 hybrid work working from home based only first and any location flexible".split(" "));
export const namesNoPlace = (text: string): boolean => normaliseText(text).split(" ").every((w) => w === "" || NO_PLACE.has(w));

/** Several places in one text: "London, UK | Anywhere". */
export const PLACES_APART = /[|;/\n•]| or /;

/** The countries and regions of one phrase that is nothing but a place this repo knows, or null. */
function knownPlace(phrase: string): LocationTags | null {
  const name = normaliseText(phrase).replace(/^the /, "");
  const country = countryCode(name);
  // Georgia is also a US state, and Jersey also what people call New Jersey.
  if (country) return { countries: country === "GE" || country === "JE" ? [country, "US"] : [country], regions: [] };
  // "Asia" is tagged APAC, which leaves out the Gulf: too narrow to say who it excludes.
  const region = name === "asia" ? null : regionByName(name);
  return region && region !== "Worldwide" ? { countries: [], regions: [region] } : null;
}

/**
 * Every place in a list ("X, Y or Z"), or null when one of them is unknown, is a world word, or there
 * is none. The match reads "Anywhere in X, Y or Z" with it too (llm/match/place.ts), and passes over
 * words like "remote" in it; the shapes here don't (`placesOnly`).
 */
export function everyPlaceKnown(list: string): LocationTags | null {
  const out: LocationTags = { countries: [], regions: [] };
  for (const part of list.split(/[,()[\]|;/\n•]| or /)) {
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

/** Letters and the few marks a list of names needs. It ends with a name: "US & remote" is not "US". */
const NAME_MARKS = /^\p{L}(?:[\p{L}\p{M}'’., &/-]*[\p{L}\p{M}.])?$/u;
/** A hyphen that isn't inside a name: "UK -US". */
const LOOSE_HYPHEN = /[^\p{L}]-|-(?!\p{L})/u;
const looksLikeNames = (text: string) => NAME_MARKS.test(text) && !LOOSE_HYPHEN.test(text);
const FILLER = /\b(?:the|and)\b|&/gi;

const namesOnly = (text: string) => !normaliseText(text).split(" ").some((w) => NO_PLACE.has(w));

/** `everyPlaceKnown` for a text that must hold nothing but names: no "remote", "first" or "hybrid". */
function placesOnly(list: string): LocationTags | null {
  return looksLikeNames(list) && namesOnly(list.replace(FILLER, " ")) ? everyPlaceKnown(list) : null;
}

const onePlace = (text: string) => (looksLikeNames(text) ? knownPlace(text) : null);

/** "Austin", "New York", "Rio de Janeiro": up to four words, each with a capital but for the small ones. */
const TOWN = /^\p{Lu}[\p{L}\p{M}'’.-]*(?: (?:\p{Lu}[\p{L}\p{M}'’.-]*|de|do|da|del|la|of|am|on|upon)){0,3}$/u;

/** Exactly "<town>, <state or country>": the country says where the town is. */
function townIn(text: string): LocationTags | null {
  const [town = "", within = "", ...rest] = text.split(/, ?/);
  if (rest.length > 0 || !TOWN.test(town) || !namesOnly(town)) return null;
  const code = clearPostalCode(within);
  const place = code ? { countries: [code], regions: [] } : onePlace(within);
  if (!place || place.countries.length === 0) return null;
  // "Asia, Japan" is two places.
  return regionsInText(town).length === 0 ? place : null;
}

const placesOrTown = (text: string) => placesOnly(text) ?? townIn(text);

const REMOTE = "(?:(?:100% |fully )?remote)";
const BEFORE = `(?:${REMOTE}(?: ?[-–—,:] ?| ))?`;
const AFTER = `(?:(?: ?[-–—,] ?| )${REMOTE}| \\(${REMOTE}\\))?`;
const OFFICE = "(?:global|worldwide) (?:hq|headquarters|office)";
const shape = (pattern: string) => new RegExp(`^${pattern}$`, "iu");

/** The shapes, each with how to read the text where its places stand. */
const SHAPES: readonly (readonly [RegExp, (places: string) => LocationTags | null])[] = [
  [shape(`${BEFORE}anywhere (?:in|within|across) (.+?)${AFTER}`), placesOrTown],
  [shape(`${REMOTE} ?\\(anywhere (?:in|within|across) ([^()]+)\\)`), placesOrTown],
  [shape(`${BEFORE}anywhere ([^ ].*?)${AFTER}`), placesOnly],
  [shape(`${BEFORE}anywhere ?\\(([^()]+)\\)${AFTER}`), placesOnly],
  [shape(`${BEFORE}anywhere ?\\[([^[\\]]+)\\]${AFTER}`), placesOnly],
  [shape(`${BEFORE}(.+?) ?[-–—] ?anywhere`), onePlace],
  [shape(`${BEFORE}(.+?) ?\\(anywhere\\)`), onePlace],
  [shape("anywhere, ?([^,]+)"), onePlace],
  [shape(`${OFFICE}(?: ?[-–—:,] ?| in )([^()[\\]]+)`), placesOrTown],
  // Not a town: "Global Office Manager, US" is a job title.
  [shape(`${OFFICE} ([^()[\\]]+)`), placesOnly],
  [shape(`${OFFICE} ?\\(([^()]+)\\)`), placesOrTown],
  [shape(`${OFFICE} ?\\[([^[\\]]+)\\]`), placesOrTown],
];

/** Longer than any real location. Past it nothing is read, and the tag stays. */
const MAX_LENGTH = 200;

/** Every run of spaces as one, a line break kept as a line break. */
export const oneSpace = (text: string): string => text.replace(/\s+/g, (s) => (s.includes("\n") ? "\n" : " ")).trim();

/** The places that limit the location, when the whole of it is one of the shapes. Null: not limited. */
function limitsIn(text: string): LocationTags | null {
  if (text.length > MAX_LENGTH) return null;
  for (const [pattern, read] of SHAPES) {
    const places = pattern.exec(text)?.[1];
    const limits = places === undefined ? null : read(places);
    if (limits) return limits;
  }
  return null;
}

/** "Across the globe", "around the world": the one way to say it without a word `regionsInText` tags. */
const ACROSS_THE_WORLD = /\b(?:across|around) the (?:whole |entire )?(?:world|globe)\b/;

/**
 * Whether one location, with the tags the job gets from it, says anywhere. `tags`: the limits must be
 * on the job. "Anywhere in Georgia" is tagged GE and may mean the US state, so it stays Worldwide
 * unless the address says US.
 */
export function reallyAnywhere(location: string, tags: { countries: ReadonlySet<string>; regions: ReadonlySet<Region> }): boolean {
  const text = oneSpace(location);
  if (!regionsInText(text).includes("Worldwide")) return text.split(PLACES_APART).some((p) => ACROSS_THE_WORLD.test(normaliseText(p)) && namesNoPlace(p));
  const limits = limitsIn(text);
  return !limits || !limits.countries.every((c) => tags.countries.has(c)) || !limits.regions.every((r) => tags.regions.has(r));
}
