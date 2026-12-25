// The sentences about where the visitor can work from (PR 10r, PRD 009).

import { describe, expect, it } from "vitest";
import { hasPlaceFilters, noJobsInPlaceNotice, placeSentence } from "./place-words";

const NONE = { emails: 0, phones: 0, links: 0 };
const ctx = (counted: boolean) => ({ counted, left: 2, now: null });

describe("the line above the results", () => {
  it("each origin says which place was used and where it came from", () => {
    expect(placeSentence({ from: "cv", country: "PT", unplacedIncluded: false })).toBe("Jobs whose ads list Portugal, a region that includes it, or a word like “anywhere”, which an ad may limit to other places. Portugal was read from your CV.");
    expect(placeSentence({ from: "choice", country: "GB", unplacedIncluded: false })).toBe("Jobs whose ads list the United Kingdom, a region that includes it, or a word like “anywhere”, which an ad may limit to other places. The United Kingdom is the country you picked.");
    expect(placeSentence({ from: "filters", countries: ["PT"], regions: ["EU"], unplacedIncluded: false })).toBe("Jobs that passed the country and region filters set by hand: Portugal, the European Union. Those filters win over “Where you can work from”.");
    expect(placeSentence({ from: "anywhere" })).toBe("Jobs in any country, because you chose “Anywhere, I’d relocate”.");
    expect(placeSentence({ from: "no_country" })).toBe("Your CV doesn’t say clearly where you live, so these jobs can be anywhere. Pick a country to narrow them.");
  });

  it("ads without a place are mentioned only when the search confirmed them", () => {
    const said = "Remote jobs whose ads give no country this site can read are included too.";
    for (const p of [{ from: "cv", country: "PT" }, { from: "choice", country: "PT" }, { from: "filters", countries: ["PT"], regions: [] }] as const) {
      const place = (unplacedIncluded: boolean) => (p.from === "filters" ? { from: p.from, countries: ["PT"], regions: [], unplacedIncluded } : { ...p, unplacedIncluded });
      expect(placeSentence(place(true))).toContain(said);
      expect(placeSentence(place(false))).not.toMatch(/no country|remote/i);
    }
  });

  it("the example speaks of the invented CV, and offers nothing to pick", () => {
    expect(placeSentence({ from: "cv", country: "GB", unplacedIncluded: false }, "the invented CV")).toContain("The United Kingdom was read from the invented CV.");
    expect(placeSentence({ from: "no_country" }, "the invented CV")).toBe("The invented CV doesn’t say clearly where the person lives, so these jobs can be anywhere.");
  });
});

describe("no jobs in the place", () => {
  it("says the match didn't count only when it didn't", () => {
    const place = { from: "cv", country: "PT", unplacedIncluded: true } as const;
    const free = noJobsInPlaceNotice(place, false, false, NONE, ctx(false))!;
    expect(free.heading).toBe("No open job close to your CV lists Portugal or a wider area that includes it.");
    expect(free.sentence).toBe(
      "The three searches drafted from your CV found nothing there, so there was nothing for the second model to read. Portugal was read from your CV. The first model had already read your CV, but this did not use one of your matches. You can look anywhere, or pick another country: nothing is sent until you press Match my CV, and a new match can use another of today’s 3.",
    );
    const paid = noJobsInPlaceNotice(place, false, false, NONE, ctx(true))!;
    expect(paid.sentence).toContain("so this attempt counted as one of today’s 3.");
    expect(paid.sentence).not.toContain("did not use");
  });

  it("with other filters on, either can be why", () => {
    expect(noJobsInPlaceNotice({ from: "choice", country: "PT", unplacedIncluded: true }, true, false, NONE, ctx(true))!.heading).toBe("No open job close to your CV lists Portugal and passes your filters.");
  });

  it("no country in the CV: said, with the ordinary heading", () => {
    const r = noJobsInPlaceNotice({ from: "no_country" }, false, false, NONE, ctx(true))!;
    expect(r.heading).toBe("No open job matched your CV.");
    expect(r.sentence).toContain("so this attempt counted as one of today’s 3. Your CV doesn’t say clearly where you live, so no country limited the search.");
  });

  it("nothing of its own to say when the control didn't limit the search", () => {
    expect(noJobsInPlaceNotice({ from: "anywhere" }, false, false, NONE, ctx(true))).toBeNull();
    expect(noJobsInPlaceNotice({ from: "filters", countries: ["PT"], regions: [], unplacedIncluded: true }, true, false, NONE, ctx(true))).toBeNull();
    expect(noJobsInPlaceNotice(undefined, false, false, NONE, ctx(true))).toBeNull();
  });
});

it("a country or a region set as a filter, and nothing else, wins over the control", () => {
  expect(hasPlaceFilters({ countries: ["PT"], regions: [] })).toBe(true);
  expect(hasPlaceFilters({ countries: [], regions: ["EU"] })).toBe(true);
  expect(hasPlaceFilters({ countries: [], regions: [] })).toBe(false);
});
