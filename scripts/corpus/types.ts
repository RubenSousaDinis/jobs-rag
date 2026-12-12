// The input format of the synthetic corpus generator. PR 2b.
//
// One `CompanySpec` per invented company, in `scripts/corpus/companies/`. Prose is written as a
// small markdown dialect (see render.ts); the company's `style` decides how it becomes HTML, so
// two companies with the same markdown still produce different markup, as real boards do.

/** How a `## Section` line is rendered. `plain` makes it an ordinary paragraph: no heading at all. */
export type HeadingStyle = "h1" | "h2" | "h3" | "h4" | "bold" | "plain";

export interface Style {
  /** `## X` lines. */
  headings: HeadingStyle;
  /** `### X` lines. Defaults to one level below `headings` (bold stays bold). */
  subheadings?: HeadingStyle;
  /** `<h2><strong>X</strong></h2>`, as Ashby's editor writes when the author also clicks bold. */
  boldInHeadings: boolean;
  /**
   * `li-p`: `<li><p>X</p></li>` (Ashby's editor). `li`: `<li>X</li>` (pasted HTML).
   * `typed`: no list at all, "• X" lines joined with <br> inside one paragraph (pasted from a doc).
   */
  lists: "li-p" | "li" | "typed";
  /** `style="min-height:1.5em"` on every paragraph and list, as Ashby's editor does. */
  paragraphAttr: boolean;
  /** An empty `<p>` before every section heading but the first. */
  spacer: boolean;
}

export type Currency = "USD" | "GBP" | "EUR" | "CAD";
export type Interval = "1 YEAR" | "1 MONTH" | "1 WEEK" | "1 HOUR";

/** One pay band. A job with several (one per country or level) shows "Multiple Ranges". */
export interface PayTier {
  /** Tier name as the employer typed it ("UK", "US - Tier 1"). */
  title: string;
  currency: Currency;
  min: number;
  max: number;
  /** Defaults to "1 YEAR". */
  interval?: Interval;
  /** On-target earnings: the band includes commission, summary reads "OTE £60K – £80K". */
  ote?: boolean;
}

export interface CompensationSpec {
  /** No tiers: the ad publishes extras only ("Offers Equity"), or nothing. */
  tiers?: PayTier[];
  equity?: boolean;
  bonus?: boolean;
  commission?: boolean;
}

export interface Place {
  location: string;
  country?: string;
  region?: string;
  locality?: string;
}

export interface JobSpec {
  /** Stable and unique within the company. The job id is derived from it, never random. */
  key: string;
  title: string;
  department: string;
  team: string;
  /** Defaults to "FullTime". */
  employmentType?: "FullTime" | "PartTime" | "Contract" | "Intern" | "Temporary";
  location: string;
  /** The structured address. Omitted: `address: null`. */
  address?: Omit<Place, "location">;
  secondaryLocations?: Place[];
  isRemote: boolean | null;
  /** `"omit"` leaves the key out of the JSON altogether (a field the API sometimes doesn't send). */
  workplaceType: "Remote" | "Hybrid" | "OnSite" | null | "omit";
  /** Omitted: no pay published (the empty compensation object real boards send). */
  compensation?: CompensationSpec;
  /** Days before the corpus date. Omitted: drawn deterministically from the real age distribution. */
  ageDays?: number;
  /** Defaults to true. */
  isListed?: boolean;
  /** Overrides the company's style for this ad only. */
  style?: Partial<Style>;
  /** Which shared company sections the ad carries, in order. Defaults to the company's layout. */
  layout?: Section[];
  /** The role-specific part of the ad, in the markdown dialect of render.ts. */
  body: string;
  /**
   * Multi-location copies: the same ad again under another location, each with its own id.
   * `edits` turn a copy into a near-copy (small text differences, so a different dedupe key).
   */
  copies?: JobCopy[];
}

export interface JobCopy {
  key: string;
  location: string;
  address?: Omit<Place, "location">;
  secondaryLocations?: Place[];
  ageDays?: number;
  compensation?: CompensationSpec;
  edits?: { find: string; replace: string }[];
}

/** `role` is the job's own body; the others are the company's shared sections. */
export type Section = "about" | "role" | "benefits";

export interface CompanySpec {
  /** The board slug: the file name, and what the crawl calls the board. */
  slug: string;
  /**
   * The `jobUrl` path segment, as published (URL-encoded). The app reads the company's display
   * name from it, so "Mossgrove%20Robotics" shows as "Mossgrove Robotics" and "quarrylane" as-is.
   */
  urlSegment: string;
  style: Style;
  /** Shared "about us" section, markdown, heading included. Two ads of one company may share it. */
  about?: string;
  /** Shared benefits section, markdown, heading included. Two ads of one company may share it. */
  benefits?: string;
  /** Defaults to ["about", "role", "benefits"]. */
  layout?: Section[];
  jobs: JobSpec[];
}
