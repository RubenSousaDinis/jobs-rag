// Nimbus Kettle: invented. A board with no open jobs, which is legitimate (spec §5.5: 6 of 50 real
// boards). The crawl must treat it as "this company has 0 jobs", not as an error.
import type { CompanySpec } from "../types";

export const nimbuskettle: CompanySpec = {
  slug: "nimbuskettle",
  urlSegment: "nimbuskettle",
  style: { headings: "h2", boldInHeadings: false, lists: "li", paragraphAttr: false, spacer: false },
  jobs: [],
};
