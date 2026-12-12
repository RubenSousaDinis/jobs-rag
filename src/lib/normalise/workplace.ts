// Remote, hybrid or on-site, from the most to the least trustworthy signal. PR 2a; lesson 01.
//
// spec §5.4: `workplaceType`, else `isRemote`, else a "remote" match in the location, else null.
// `isRemote: false` is not read as on-site: real boards send `Hybrid` jobs with `isRemote: true`
// and on-site ones with `false`, so `false` only says "not fully remote", which could be hybrid.

import type { Workplace } from "./enums";

const WORKPLACE_TYPES: Readonly<Record<string, Workplace>> = {
  remote: "remote",
  hybrid: "hybrid",
  onsite: "onsite",
};

export interface WorkplaceInput {
  workplaceType?: string | null;
  isRemote?: boolean | null;
  locations: readonly string[];
}

export function normaliseWorkplace(input: WorkplaceInput): Workplace | null {
  if (input.workplaceType) {
    // "OnSite" → "onsite"; tolerate "On-site" and "on site" spellings too.
    const fromType = WORKPLACE_TYPES[input.workplaceType.toLowerCase().replace(/[^a-z]/g, "")];
    if (fromType) return fromType;
  }
  if (input.isRemote === true) return "remote";
  if (input.locations.some((l) => /\bremote\b/i.test(l))) return "remote";
  return null;
}
