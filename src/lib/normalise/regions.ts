// Which countries each region tag covers, for the location filter. PR 5; lesson 04.
//
// `regions` on a job holds only what its location string literally says (location.ts): a job in
// "Barcelona" has country `ES` and no `EU` tag. So a filter for EU must also match every EU member
// country (spec §7, CTO 2026-12-12). This file is the one static table that expansion reads; the
// fixture needles (scripts/corpus/needles.ts) import it too, so the SQL filter and the needles'
// TypeScript predicates can't disagree about who is in the EU.
//
// Edges, decided here and nowhere else:
//   - Europe is the EU plus the rest of geographic Europe without Russia and Turkey (both span two
//     continents and job ads rarely mean them by "Europe"). Both are in EMEA.
//   - EMEA is Europe, the Middle East, Africa, and Russia.
//   - APAC is East, South-East and South Asia plus Oceania. Central Asia is in no region: ads that
//     say "APAC" almost never mean it, and a missing match is cheaper than a wrong one.
//   - UK is GB; US is US. Overseas territories are not expanded.
//   - Worldwide has no member countries: it is a tag on the job, and a job tagged Worldwide passes
//     every location filter (see `expandLocationFilter`).
//   - The table is read both ways: a region filter matches its member countries, and a country
//     filter matches the region tags that contain it.

import type { Region } from "./enums";

const EU_MEMBERS = "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(" ");

const EUROPE_OUTSIDE_EU = "AD AL AX BA BY CH FO GB GG GI IM IS JE LI MC MD ME MK NO RS SM UA VA XK".split(" ");

const MIDDLE_EAST = "AE BH EG IL IQ IR JO KW LB OM PS QA SA SY TR YE".split(" ");

const AFRICA = (
  "AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR " +
  "MU MW MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW"
).split(" ");

const AMERICAS = (
  "AG AI AR AW BB BL BM BO BQ BR BS BZ CA CL CO CR CU CW DM DO EC FK GD GF GL GP GT GY HN HT JM KN " +
  "KY LC MF MQ MS MX NI PA PE PM PR PY SR SV SX TC TT US UY VC VE VG VI"
).split(" ");

const APAC = (
  "AF AS AU BD BN BT CC CK CN CX FJ FM GU HK ID IN IO JP KH KI KP KR LA LK MH MM MN MO MP MV MY NC " +
  "NF NP NR NU NZ PF PG PH PK PN PW SB SG TH TK TL TO TV TW VN VU WF WS"
).split(" ");

/** Member countries (ISO-2) of each region tag. */
export const REGION_COUNTRIES: Readonly<Record<Region, readonly string[]>> = {
  EU: EU_MEMBERS,
  Europe: [...EU_MEMBERS, ...EUROPE_OUTSIDE_EU],
  EMEA: [...new Set([...EU_MEMBERS, ...EUROPE_OUTSIDE_EU, ...MIDDLE_EAST, ...AFRICA, "RU"])],
  UK: ["GB"],
  US: ["US"],
  Americas: AMERICAS,
  APAC,
  Worldwide: [],
};

/**
 * Region tags a filter for a region also accepts, besides its own: a job tagged "UK" is in Europe,
 * one tagged "EU" is in EMEA. Not the other way round: "Remote - Europe" may mean Switzerland, so it
 * does not pass a filter for EU.
 */
export const REGION_SUBREGIONS: Readonly<Record<Region, readonly Region[]>> = {
  EU: [],
  Europe: ["EU", "UK"],
  EMEA: ["Europe", "EU", "UK"],
  UK: [],
  US: [],
  Americas: ["US"],
  APAC: [],
  Worldwide: [],
};

/**
 * Territories and the country each belongs to. The regions above leave them out ("Overseas territories
 * are not expanded"), so the table can't say one is outside the EU or the US: Réunion is in the EU and
 * Puerto Rico is in the United States for a job ad's purposes. PR 10q.
 */
const TERRITORIES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries({
    US: "PR GU VI AS MP UM",
    FR: "RE GP MQ GF YT MF BL PM WF PF NC TF",
    NL: "AW CW SX BQ",
    DK: "GL FO",
    GB: "GI GG JE IM BM KY VG TC AI MS FK SH IO PN GS",
    FI: "AX",
    NO: "SJ BV",
    AU: "CX CC NF HM",
    NZ: "CK NU TK",
    CN: "HK MO",
  }).flatMap(([country, codes]) => codes.split(" ").map((c) => [c, country])),
);

/** The country a territory belongs to, or null for a country. */
export const territoryOf = (iso2: string): string | null => (Object.hasOwn(TERRITORIES, iso2) ? TERRITORIES[iso2]! : null);

/**
 * Whether "`iso2` is not in region R" can be read from the table. Not for a territory, not for Turkey
 * and Russia (both span two continents; see the edges above), and not for a country in no region.
 */
export const regionsAreComplete = (iso2: string): boolean => territoryOf(iso2) === null && iso2 !== "TR" && iso2 !== "RU" && regionsContaining(iso2).length > 0;

const EU_SET = new Set(EU_MEMBERS);

/** True for a country in the EU. */
export const isEuCountry = (iso2: string) => EU_SET.has(iso2);

export interface ExpandedLocation {
  /** A job passes when its `regions` overlaps these... */
  regions: string[];
  /** ...or its `countries` overlaps these. */
  countries: string[];
}

/** The regions (not Worldwide) whose member list holds `iso2`: PT → EU, Europe, EMEA. */
export function regionsContaining(iso2: string): Region[] {
  return (Object.keys(REGION_COUNTRIES) as Region[]).filter((r) => REGION_COUNTRIES[r].includes(iso2));
}

/**
 * The location filter as two overlap tests, or null when there is no location filter.
 *
 * A job passes when any of its region tags or countries is in the expanded sets:
 *   - a region filter accepts the region, its sub-regions, and its member countries;
 *   - a country filter accepts the country and every region tag that contains it (CTO,
 *     2026-12-12): a job tagged "Remote - EU" is open to someone in Portugal, so PT passes it, and
 *     CH passes a Europe tag but not an EU tag;
 *   - `Worldwide` is always in the region set: a job open to anyone, anywhere, passes every location
 *     filter (spec §7). A filter for Worldwide alone matches only jobs tagged Worldwide.
 */
export function expandLocationFilter(countries: readonly string[], regions: readonly Region[]): ExpandedLocation | null {
  if (countries.length === 0 && regions.length === 0) return null;
  const regionSet = new Set<string>(["Worldwide"]);
  const countrySet = new Set<string>(countries);
  for (const c of countries) for (const r of regionsContaining(c)) regionSet.add(r);
  for (const r of regions) {
    regionSet.add(r);
    for (const sub of REGION_SUBREGIONS[r]) regionSet.add(sub);
    for (const c of REGION_COUNTRIES[r]) countrySet.add(c);
  }
  return { regions: [...regionSet].sort(), countries: [...countrySet].sort() };
}

/** The same test in TypeScript, for the needles and for tests that compare it with the SQL. */
export function passesLocation(
  job: { countries: readonly string[]; regions: readonly string[] },
  expanded: ExpandedLocation | null,
): boolean {
  if (!expanded) return true;
  return job.regions.some((r) => expanded.regions.includes(r)) || job.countries.some((c) => expanded.countries.includes(c));
}
