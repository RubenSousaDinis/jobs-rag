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
const CANADA_PROVINCE_CODES = new Set("AB BC MB NB NL NS ON PE QC SK".split(" "));
const POSTAL_CODE_PATTERN = /(?:,\s*|\()([A-Z]{2})(?=\s*(?:\)|,|\||$))/g;

/** Every normalised phrase that names a country, US states included. */
const COUNTRY_LOOKUP: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [code, name] of Object.entries(COUNTRY_NAMES)) map.set(normaliseText(name), code);
  for (const [alias, code] of Object.entries(COUNTRY_ALIASES)) map.set(alias, code);
  for (const state of US_STATE_NAMES) map.set(state, "US");
  return map;
})();

/** Longest first, so "new mexico" wins over "mexico". */
const COUNTRY_PHRASES = [...COUNTRY_LOOKUP.entries()].sort((a, b) => b[0].length - a[0].length);

/** Country codes named anywhere in a free-text string. */
export function countriesInText(text: string): string[] {
  const found = new Set<string>();

  for (const match of text.matchAll(POSTAL_CODE_PATTERN)) {
    const code = match[1] ?? "";
    if (US_STATE_CODES.has(code)) found.add("US");
    else if (CANADA_PROVINCE_CODES.has(code)) found.add("CA");
  }

  // Padded with spaces so `includes(" x ")` is a whole-word match. A matched phrase is blanked
  // out, so "Papua New Guinea" doesn't also count as "Guinea".
  let haystack = ` ${normaliseText(text)} `;
  for (const [phrase, code] of COUNTRY_PHRASES) {
    const needle = ` ${phrase} `;
    if (!haystack.includes(needle)) continue;
    found.add(code);
    haystack = haystack.split(needle).join("  ");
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

/** Region tags a free-text string names. "European Union" is EU only, not also Europe. */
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

export interface LocationInput {
  location: string;
  addressCountry?: string | null;
  secondary?: readonly { location: string; addressCountry?: string | null }[];
}

export interface LocationTags {
  countries: string[];
  regions: Region[];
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
    const fromAddress = countryCode(place.addressCountry);
    if (fromAddress) countries.add(fromAddress);
    for (const code of countriesInText(place.location)) countries.add(code);
    for (const region of regionsInText(place.location)) regions.add(region);
    if (place.addressCountry) for (const region of regionsInText(place.addressCountry)) regions.add(region);
  }

  return { countries: [...countries].sort(), regions: [...regions].sort() };
}
