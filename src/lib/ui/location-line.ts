// The location on a result card's facts line. PR 5n; issue #68.
//
// A job's location tags come from its primary location and every secondary location (normalise/
// location.ts), but the card's location text is only the primary one. So a job based in Poland and
// also open in Germany passes a Germany filter and used to read "Poland": correct, and looking
// wrong. When the text doesn't itself show why the job passed, the tags that did are added:
// "Poland · also Germany".
//
// Pure, no server imports: the same reading as the note's "Filters it passed" row, in one line.

import { COUNTRY_NAMES } from "../normalise/countries";
import type { Region } from "../normalise/enums";
import { normaliseLocation, regionsInText } from "../normalise/location";
import { expandLocationFilter, passesLocation } from "../normalise/regions";

/** Matched tags named on the line; the rest are counted. */
const MAX_NAMED = 3;

export interface LocationCard {
  location: string;
  /** Absent from an older search service: then the text is shown as it is. */
  countries?: readonly string[];
  regions?: readonly string[];
}

export function locationLine(card: LocationCard, filters: { countries: readonly string[]; regions: readonly Region[] }): string {
  const expanded = expandLocationFilter(filters.countries, filters.regions);
  if (!expanded || card.countries === undefined || card.regions === undefined) return card.location;
  // The text's own tags, read the way the crawl read it (without the address, which the card lacks).
  const text = normaliseLocation({ location: card.location });
  if (passesLocation(text, expanded)) return card.location;
  // Before PR 2d "Anywhere in France" itself gave the Worldwide tag, and rows keep it until they are
  // crawled again. The card can't show whether the tag came from there or from a second location, so
  // the line doesn't add "also Worldwide" to a text that has the word.
  if (card.regions.includes("Worldwide") && regionsInText(card.location).includes("Worldwide")) return card.location;

  // Worldwide first: it alone explains the pass. Then regions, then countries by name.
  const regions = card.regions.filter((r) => expanded.regions.includes(r)).sort((a, b) => Number(b === "Worldwide") - Number(a === "Worldwide"));
  const countries = card.countries
    .filter((c) => expanded.countries.includes(c))
    .map((c) => COUNTRY_NAMES[c] ?? c)
    .sort((a, b) => a.localeCompare(b, "en"));
  const matched = [...regions, ...countries];
  if (matched.length === 0) return card.location;
  const named = matched.slice(0, MAX_NAMED).join(", ");
  const rest = matched.length - MAX_NAMED;
  return `${card.location} · also ${named}${rest > 0 ? ` and ${rest} more` : ""}`;
}
