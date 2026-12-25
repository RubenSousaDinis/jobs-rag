// Free-text locations → ISO-2 countries and region tags. PR 2a; lesson 01.
//
// Inputs are what Ashby publishes: the `location` string ("Remote - European Union", "New York,
// NY"), the structured `address.postalAddress.addressCountry` ("USA", "Czech Republic", "European
// Union"), and the same two for each secondary location. Countries come from both; regions only
// from what a string literally says (spec §5.4): "Remote - European Union" → ['EU'], never a
// region inferred from a list of countries.

import { COUNTRY_NAMES } from "./countries";
import type { Region } from "./enums";

/** Lowercase, no accents, "&" → "and", punctuation → spaces, one space between words. */
export function normaliseText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\bst\.\s*/g, "saint ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Spellings seen in job ads that CLDR names differently. Keys are already normalised. */
const COUNTRY_ALIASES: Readonly<Record<string, string>> = {
  usa: "US",
  us: "US",
  "u s": "US",
  "u s a": "US",
  "united states of america": "US",
  uk: "GB",
  // "U.K." normalises to "u k", as "U.S." does to "u s" (PR 2c).
  "u k": "GB",
  "great britain": "GB",
  britain: "GB",
  england: "GB",
  scotland: "GB",
  wales: "GB",
  "northern ireland": "GB",
  uae: "AE",
  turkey: "TR",
  "czech republic": "CZ",
  "hong kong": "HK",
  macau: "MO",
  macao: "MO",
  korea: "KR",
  "republic of korea": "KR",
  "russian federation": "RU",
  "the netherlands": "NL",
  holland: "NL",
  "viet nam": "VN",
  myanmar: "MM",
  burma: "MM",
  "ivory coast": "CI",
  "cote d ivoire": "CI",
  "dr congo": "CD",
  palestine: "PS",
  bosnia: "BA",
  macedonia: "MK",
  swaziland: "SZ",
  "cabo verde": "CV",
  brasil: "BR",
  deutschland: "DE",
  espana: "ES",
  trinidad: "TT",
  // A misspelling that occurs in real `addressCountry` values.
  austrailia: "AU",
};

// The 50 states and DC. Georgia is left out: as a bare word it is more often the country.
const US_STATE_NAMES = [
  "alabama", "alaska", "arizona", "arkansas", "california", "colorado", "connecticut", "delaware",
  "florida", "hawaii", "idaho", "illinois", "indiana", "iowa", "kansas", "kentucky", "louisiana",
  "maine", "maryland", "massachusetts", "michigan", "minnesota", "mississippi", "missouri",
  "montana", "nebraska", "nevada", "new hampshire", "new jersey", "new mexico", "new york",
  "north carolina", "north dakota", "ohio", "oklahoma", "oregon", "pennsylvania", "rhode island",
  "south carolina", "south dakota", "tennessee", "texas", "utah", "vermont", "virginia",
  "washington", "west virginia", "wisconsin", "wyoming", "district of columbia",
];

/**
 * Postal codes after a comma or in brackets: "Austin, TX", "Remote Office (FL)". DE and IN are
 * left out: "Berlin, DE" and "Pune, IN" mean Germany and India far more often than Delaware or
 * Indiana. CA means California here, not Canada.
 */
const US_STATE_CODES = new Set(
  ("AL AK AZ AR CA CO CT FL GA HI ID IL IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND " +
    "OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC").split(" "),
);
/**
 * DE and IN as US states: only right after a part that names a country ("Peru, IN", "Lebanon, IN"),
 * where India or Germany can't be meant, since nobody writes "Peru, India" as "Peru, IN".
 */
const AMBIGUOUS_US_STATE_CODES = new Set(["DE", "IN"]);
const CANADA_PROVINCE_CODES = new Set("AB BC MB NB NL NS ON PE QC SK".split(" "));
const US_STATE_NAME_SET = new Set(US_STATE_NAMES);
/** In job locations these full names mean the city, so they never mark the part before as a town. */
const STATE_NAMES_USED_AS_CITIES = new Set(["new york", "washington"]);

/** Every normalised phrase that names a country, US states included. */
const COUNTRY_LOOKUP: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [code, name] of Object.entries(COUNTRY_NAMES)) map.set(normaliseText(name), code);
  for (const [alias, code] of Object.entries(COUNTRY_ALIASES)) map.set(alias, code);
  for (const state of US_STATE_NAMES) map.set(state, "US");
  return map;
})();

/**
 * Place names that contain a country's name and are not that country (PR 2c). They take part in
 * the longest-match-wins pass below, so the longer name claims the words first: "New South Wales"
 * is Australia, never Wales. Free text only: a structured country field never holds these.
 * Each is here because the shorter name inside it is a country or a country alias:
 */
const PLACES_CONTAINING_A_COUNTRY: Readonly<Record<string, string>> = {
  "jersey city": "US", // a city in New Jersey; Jersey (JE) is the Channel Island
  "jersey shore": "US", // the New Jersey coast, also a town in Pennsylvania
  "north jersey": "US",
  "south jersey": "US",
  "new england": "US", // the north-eastern US states; "England" is an alias of GB
  "new south wales": "AU", // an Australian state; "Wales" is an alias of GB
  "new holland": "US", // a town in Pennsylvania; "Holland" is an alias of NL
  // "New Jersey" and "New Mexico" are US state names, so they are in the table already.
};

/** Longest first, so "new mexico" wins over "mexico" and "jersey city" over "jersey". */
const COUNTRY_PHRASES = [...COUNTRY_LOOKUP.entries(), ...Object.entries(PLACES_CONTAINING_A_COUNTRY)].sort(
  (a, b) => b[0].length - a[0].length,
);

/** Country codes whose names (or a US state's name) occur as whole words in `text`. */
function countriesByName(text: string): string[] {
  const found = new Set<string>();
  // Padded with spaces so `includes(" x ")` is a whole-word match. A matched phrase is blanked
  // out, so "Papua New Guinea" doesn't also count as "Guinea" and "New Mexico" not as "Mexico".
  let haystack = ` ${normaliseText(text)} `;
  for (const [phrase, code] of COUNTRY_PHRASES) {
    const needle = ` ${phrase} `;
    if (!haystack.includes(needle)) continue;
    found.add(code);
    haystack = haystack.split(needle).join("  ");
  }
  return [...found];
}

interface Part {
  text: string;
  /** The separator in front of the part: "", ",", "(", ")", "[" or "]". */
  after: string;
}

// Several places in one string: "London, UK | New York, NY". Lowercase " or " only, so the
// Oregon code in "Portland, OR" is never taken for a separator.
export const PLACE_SEPARATOR = /\s*[|;/\n•]\s*| or /;
const PART_SEPARATOR = /\s*([,()[\]])\s*/g;

/** One place's comma- and bracket-separated parts, each with the separator in front of it. */
function splitParts(place: string): Part[] {
  const parts: Part[] = [];
  let start = 0;
  let after = "";
  const push = (raw: string) => {
    const text = raw.trim();
    if (text) parts.push({ text, after });
  };
  for (const m of place.matchAll(PART_SEPARATOR)) {
    push(place.slice(start, m.index));
    after = m[1] ?? "";
    start = (m.index ?? 0) + m[0].length;
  }
  push(place.slice(start));
  return parts;
}

/** Only capitals, with or without dots: "UK", "USA", "UAE", "U.K.". */
const isAbbreviation = (text: string) => /^(?:[A-Z]\.?){2,}$/.test(text.trim());

/** A two-letter postal code where the old pattern took one: after a comma or an opening bracket. */
const postalCode = (p: Part) => ((p.after === "," || p.after === "(") && /^[A-Z]{2}$/.test(p.text) ? p.text : null);

/**
 * Country codes named in a free-text location.
 *
 * The rule (PR 2c, lesson 01): a country name is a whole word, as before; the longest place name
 * wins, so a name that contains a country's name ("Papua New Guinea", "New Mexico", "Jersey City",
 * "New England", PLACES_CONTAINING_A_COUNTRY) claims its words before the country can; and a US
 * context wins over a country of the same name. Within one place (the string split on "|", ";",
 * "/", " or "):
 *   1. A part followed directly by a US state, as a postal code or a full name, is a US town or
 *      county, so the countries its name contains are dropped: "Lebanon, NH", "Panama City, FL",
 *      "Lebanon, New Hampshire". Only where a town can stand: the first part of a place, or a part
 *      right after a state or a country. So in a comma list of several places a country keeps its
 *      tag: "London, UK, New York, NY" is GB and US, "Paris, France, Texas" is FR and US.
 *      A state by full name doesn't mark when it is itself a town (followed by a state code:
 *      "Indiana, PA"), and "New York" and "Washington" by full name never mark: in job locations
 *      they are the cities ("UK, New York" is GB and US). "DE" and "IN" count as states only right
 *      after a country name in a town position: "Peru, IN" is Indiana, "Pune, IN" stays nothing.
 *   2. A postal code is the country it restates, not a US state, when the part right before or
 *      after it names that country: "Tel Aviv, IL, Israel" is IL only, "Canada, CA" is CA only.
 *      A country elsewhere in the list doesn't count: "Chicago, IL, Tel Aviv, Israel" is IL and US.
 *      "CA" after a Canadian province is Canada: "Toronto, ON, CA".
 *   3. Georgia is the country unless the place has another US marker: "Atlanta, Georgia, USA" is
 *      US only, "Tbilisi, Georgia" is GE. Bare "Atlanta, Georgia" stays GE: without a city list
 *      there is nothing to tell them apart.
 * An all-capitals abbreviation is never a town, so "UK, CA" is GB and US and "UAE, IN" is AE.
 * Not solved, on purpose: "Panama City" with no state (Florida or Panama), "Tel Aviv, IL" with no
 * country, and a country name first in a list followed by a US state ("Netherlands, Indiana",
 * "Poland, Ohio", "India, CA"), which reads as a US town; "Remote (Peru, IN)" keeps PE, since "Peru" there is not in a town
 * position. Where the two readings can't be told apart, a part that is not in a town position keeps
 * its country: a job shown to one extra person costs less than a job hidden from the right one.
 *
 * The structured address country is not consulted here, and `normaliseLocation` keeps the union of
 * both. When the text names a country the address doesn't, the text wins: an address is one office,
 * while the text says where the job is open ("Remote, US or Canada" with a US address keeps CA).
 * Dropping text countries that disagree with the address would lose those, so the text rule fixes
 * its own false matches instead (the place-name list and the US context above).
 */
export function countriesInText(text: string): string[] {
  const found = new Set<string>();

  for (const place of text.split(PLACE_SEPARATOR)) {
    const parts = splitParts(place);
    const named = parts.map((p) => countriesByName(p.text));
    const codes = parts.map(postalCode);
    const fromCodes = new Set<string>();
    // Parts that turned out to be US place names: their country names don't count (rule 1).
    const usTown = parts.map(() => false);

    // Where a town can stand: the first part of a place, or right after a state or a country. In
    // "London, UK, New York, NY" the part "UK" follows a city, so it is a country, not a town.
    // A town is written as a word ("Lebanon", "Jersey City"), never as an all-capitals abbreviation
    // ("UK", "USA", "U.K."), so an abbreviation is never a town: "UK, DE" is GB, not Delaware.
    const townPosition = (j: number) =>
      !isAbbreviation(parts[j]?.text ?? "") && (j === 0 || (j > 0 && (codes[j - 1] !== null || (named[j - 1] ?? []).length > 0)));
    const markTown = (j: number) => {
      if (j >= 0 && townPosition(j)) usTown[j] = true;
    };
    const adjacentNames = (i: number, code: string) => [i - 1, i + 1].some((j) => (named[j] ?? []).includes(code));

    parts.forEach((part, i) => {
      const code = codes[i];
      const prev = parts[i - 1];
      if (!code) {
        // A state by full name marks the town before it, unless the name is itself a town here:
        // followed by a state code ("Indiana, PA"), or a name that job ads use for the city
        // ("New York", "Washington").
        const name = normaliseText(part.text);
        if (US_STATE_NAME_SET.has(name) && !STATE_NAMES_USED_AS_CITIES.has(name) && codes[i + 1] == null) markTown(i - 1);
        return;
      }
      if (CANADA_PROVINCE_CODES.has(code) || (code === "CA" && prev && CANADA_PROVINCE_CODES.has(prev.text))) {
        fromCodes.add("CA");
      } else if (adjacentNames(i, code)) {
        // Rule 2: the part next to the code names this country; the code restates it.
      } else if (US_STATE_CODES.has(code)) {
        fromCodes.add("US");
        markTown(i - 1);
      } else if (AMBIGUOUS_US_STATE_CODES.has(code) && i > 0 && townPosition(i - 1) && (named[i - 1] ?? []).some((c) => c !== "US")) {
        fromCodes.add("US");
        usTown[i - 1] = true;
      }
    });

    const otherUsMarker = (i: number) =>
      fromCodes.has("US") || named.some((codes, j) => j !== i && !usTown[j] && codes.includes("US"));

    named.forEach((codes, i) => {
      for (const code of codes) {
        if (usTown[i] && code !== "US") continue;
        if (code === "GE" && otherUsMarker(i)) found.add("US");
        else found.add(code);
      }
    });
    for (const code of fromCodes) found.add(code);
  }
  return [...found];
}

/** One structured country field ("USA", "Czech Republic") → its code, or null ("European Union"). */
export function countryCode(name: string | null | undefined): string | null {
  if (!name) return null;
  return COUNTRY_LOOKUP.get(normaliseText(name)) ?? null;
}

/** Region phrases, normalised. */
const REGION_PHRASES: readonly (readonly [string, Region])[] = [
  ["european union", "EU"],
  ["eu", "EU"],
  ["europe", "Europe"],
  ["european", "Europe"],
  ["emea", "EMEA"],
  ["uk", "UK"],
  ["u k", "UK"],
  ["united kingdom", "UK"],
  ["us", "US"],
  ["usa", "US"],
  ["u s", "US"],
  ["u s a", "US"],
  ["united states", "US"],
  ["united states of america", "US"],
  ["americas", "Americas"],
  ["north america", "Americas"],
  ["latin america", "Americas"],
  ["south america", "Americas"],
  ["latam", "Americas"],
  ["apac", "APAC"],
  ["asia pacific", "APAC"],
  ["asia", "APAC"],
  ["worldwide", "Worldwide"],
  ["global", "Worldwide"],
  ["anywhere", "Worldwide"],
];

// Longest first, blanking matches, for the same reason as countries.
const REGION_PHRASES_LONGEST_FIRST = [...REGION_PHRASES].sort((a, b) => b[0].length - a[0].length);

/**
 * Region tags a free-text string names. "European Union" is EU only, not also Europe. Word by word:
 * "Anywhere in France" gives Worldwide here, and `normaliseLocation` decides whether a job gets it.
 */
export function regionsInText(text: string): Region[] {
  let haystack = ` ${normaliseText(text)} `;
  const found = new Set<Region>();
  for (const [phrase, region] of REGION_PHRASES_LONGEST_FIRST) {
    const needle = ` ${phrase} `;
    if (!haystack.includes(needle)) continue;
    found.add(region);
    haystack = haystack.split(needle).join("  ");
  }
  return [...found];
}

const REGION_LOOKUP: ReadonlyMap<string, Region> = new Map(REGION_PHRASES);

/** The region tag of a phrase that is nothing but a region's name ("EU"), or null ("South-East Asia"). */
export const regionByName = (name: string): Region | null => REGION_LOOKUP.get(normaliseText(name)) ?? null;

export interface LocationInput {
  location: string;
  addressCountry?: string | null;
  secondary?: readonly { location: string; addressCountry?: string | null }[];
}

export interface LocationTags {
  countries: string[];
  regions: Region[];
}

// ---- "anywhere" ----

const WORLD_WORD = /\b(?:anywhere|worldwide|global|globally|world|globe)\b/;
/** True when the text has a word for the whole world, whatever stands beside it. */
export const saysAnywhere = (text: string): boolean => WORLD_WORD.test(normaliseText(text));

/** Words that name no place. A place made only of them, one of them a world word, is anywhere. */
const NO_PLACE = new Set("anywhere worldwide global globally world globe the in within across around whole entire remote remotely fully 100 hybrid work working from home based only first and any location flexible".split(" "));
export const namesNoPlace = (text: string): boolean => normaliseText(text).split(" ").every((w) => w === "" || NO_PLACE.has(w));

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
 * is none. The match reads "Anywhere in X, Y or Z" with it too (llm/match/place.ts).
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

/** "Global HQ", "Worldwide headquarters": the world word describes an office, not where the job is open. */
const WORLD_OFFICE = /\b(?:global|worldwide|world)\s+(?:hq|headquarters?|head\s+office|offices?)\b/gi;
/** A state or province code that is no country's code: NY, TX, ON; not CA, IL or IN. */
const CLEAR_POSTAL_CODE = /([,(]\s*)([A-Z]{2})(?=\s*(?:[,)]|$))/g;
/** Characters that may stand between "anywhere" and the place that limits it. Not "+" or "&". */
const LINK = /^[\s.:,()[\]\p{Dash}]*$/u;

/** True when each "anywhere" (written @, filler words already gone) is joined to a place that limits it. */
function anywhereIsLimited(piece: string): boolean {
  return [...piece.matchAll(/@/g)].every(({ index }) => {
    const [, before = "", gapBefore = ""] = /^(.*?)([^\p{L}\p{N}]*)$/su.exec(piece.slice(0, index))!;
    const [, gapAfter = "", after = ""] = /^([^\p{L}\p{N}]*)(.*)$/su.exec(piece.slice(index + 1))!;
    if (after && LINK.test(gapAfter) && !/^and\b/i.test(after)) {
      // "Anywhere, Canada" reads as town and country; "US, Anywhere, UK" and "Anywhere, US, UK" are lists.
      if (!gapAfter.includes(",") || (!before && !after.includes(","))) return true;
    }
    // The separator next to the place decides: "US - Anywhere", "US (Remote, Anywhere)", not "US, Anywhere".
    return before !== "" && LINK.test(gapBefore) && !/\band$/i.test(before) && !/^[.\s]*,/.test(gapBefore);
  });
}

/**
 * Does this location really say anywhere? Only then does a job get the Worldwide tag, which passes
 * every location filter (PR 2d, #117, lesson 2d).
 *
 * The rule, in words. Each place of the location (split on "|", ";", a new line) is read alone, and
 * one that says anywhere is enough. A place with a world word says anywhere unless ALL of this holds:
 *   1. The word is one a place can limit. That is "anywhere", or "global"/"worldwide" in front of
 *      "HQ", "headquarters" or "office". On its own "worldwide" or "global" names the world, so what
 *      stands beside it is something else: "Worldwide (HQ in Germany)", "US, Canada, Worldwide".
 *   2. "Anywhere" is joined to a place, not listed beside it. Joined: "anywhere in X", "Anywhere (X)",
 *      "X - Anywhere", "Anywhere X", "Anywhere, X". Listed: "X or anywhere", "X/Anywhere",
 *      "X and anywhere", "X, Anywhere", "Anywhere, X, Y". After a place, "work from anywhere" is a
 *      promise of its own: "Germany - work from anywhere".
 *   3. Every other word is a known place or a word that names none (NO_PLACE). So a place the tables
 *      don't have ("Iberia", "Lisbon", "the EEA", "the Nordics") and every "except", "outside",
 *      "hours" or "preferably" keeps the tag, without a list of such words.
 *   4. The job already carries the tags of all those places. "Anywhere in Georgia" is tagged GE and may
 *      mean the US state: unless the address says US, it stays Worldwide.
 * In doubt the tag stays: a wrong tag shows a job to one person too many, a missing one hides it from
 * everyone who filters.
 */
function reallyAnywhere(location: string, tags: { countries: ReadonlySet<string>; regions: ReadonlySet<Region> }): boolean {
  return location.replace(/\band\/or\b/gi, "or").split(/[|;\n•]/).some((place) => {
    if (!saysAnywhere(place)) return false;
    const pieces = place.split(PLACE_SEPARATOR);
    if (pieces.some((p) => saysAnywhere(p) && namesNoPlace(p))) return true;
    // Without a word this repo tags, "World Trade Center" and "globally distributed" say nothing.
    if (!regionsInText(place).includes("Worldwide")) return false;

    const marked = pieces.map((p) =>
      p
        .replace(WORLD_OFFICE, ",")
        .replace(CLEAR_POSTAL_CODE, (all, sep: string, code: string) =>
          COUNTRY_NAMES[code] ? all : US_STATE_CODES.has(code) ? `${sep}United States` : CANADA_PROVINCE_CODES.has(code) ? `${sep}Canada` : all,
        )
        // Rule 2: the slash is no LINK, so only a place after "work from anywhere" can limit it.
        .replace(/\bfrom\s+anywhere\b/gi, "/@")
        .replace(/\banywhere\b/gi, "@")
        // "IN" in capitals is Indiana or India, not the word: no known place.
        .replace(/\bIN\b/g, "unclear")
        // "and" stays: it joins two places, and rule 2 reads it.
        .replace(/[\p{L}\p{N}]+/gu, (w) => (!/^and$/i.test(w) && NO_PLACE.has(w.toLowerCase()) && !saysAnywhere(w) ? "" : w)),
    );
    if (marked.some(saysAnywhere)) return true; // rule 1
    if (!marked.every(anywhereIsLimited)) return true; // rule 2
    const limits = everyPlaceKnown(marked.join(" / ").replace(/\/?@/g, " "));
    if (!limits) return true; // rule 3
    return !(limits.countries.every((c) => tags.countries.has(c)) && limits.regions.every((r) => tags.regions.has(r))); // rule 4
  });
}

/** Countries and regions for one job, sorted so equal inputs give equal arrays (and hashes). */
export function normaliseLocation(input: LocationInput): LocationTags {
  const places = [
    { location: input.location, addressCountry: input.addressCountry ?? null },
    ...(input.secondary ?? []).map((s) => ({ location: s.location, addressCountry: s.addressCountry ?? null })),
  ];

  const countries = new Set<string>();
  const regions = new Set<Region>();
  for (const place of places) {
    const texts = [place.location, place.addressCountry ?? ""];
    const own = { countries: new Set(countriesInText(place.location)), regions: new Set(texts.flatMap(regionsInText)) };
    const fromAddress = countryCode(place.addressCountry);
    if (fromAddress) own.countries.add(fromAddress);
    own.regions.delete("Worldwide");
    if (texts.some((t) => reallyAnywhere(t, own))) own.regions.add("Worldwide");
    for (const code of own.countries) countries.add(code);
    for (const region of own.regions) regions.add(region);
  }

  return { countries: [...countries].sort(), regions: [...regions].sort() };
}
