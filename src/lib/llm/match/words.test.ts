// Every sentence of design 10 handoff 6.1, word for word, from the one source the page and the
// server share (CTO, PR 10d decision 1), plus the forms each takes for `counted`. PR 10d.
//
// The expected strings are typed out here, not built from the same helpers, so a change to the
// words has to be made twice: once in words.ts and once in the handoff's table it copies.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  answerFailedNotice,
  cancelledNotice,
  cutOffNotice,
  cvCount,
  cvCountAnnouncement,
  cvError,
  FORM_WORDS,
  inTime,
  internalNotice,
  leftLine,
  matchAgainLine,
  noJobsNotice,
  notSavedNotice,
  profileNotice,
  refusalMessage,
  refusalNotice,
  removedLong,
  removedShort,
  searchNotice,
  WAIT_WORDS,
  wordsOnlyNotice,
} from "./words";

// 14:48 UTC: the day's reset is 9 h 12 min away, as in the handoff's examples.
const NOW = new Date("2026-12-13T14:48:00.000Z");
const MIDNIGHT = "2026-12-14T00:00:00.000Z";
const NEW_YEAR = "2027-01-01T00:00:00.000Z";
const SOME = { emails: 1, phones: 1, links: 2 };
const NONE = { emails: 0, phones: 0, links: 0 };
const NO_CALLS = { calls: [], totalUsd: "0.000000" };
const ctx = (counted: boolean, left: number | null = 2) => ({ counted, left, now: NOW });
const opus = { calls: [{ kind: "cv_profile" as const, model: "claude-haiku-5-5", costUsd: "0.003100", costIsWorstCase: false }, { kind: "cv_answer" as const, model: "claude-opus-5-5", costUsd: "0.021400", costIsWorstCase: false }], totalUsd: "0.024500" };

describe("the form's fixed words", () => {
  it("privacy, the five paragraphs: the PDF's first (PR 10k, handoff 11.6), the country's third (PR 10r)", () => {
    expect(FORM_WORDS.privacy.map(([b, r]) => `${b} ${r}`)).toEqual([
      "A PDF stays on this device. This browser takes the text out of it and puts it in the box above. The file is never sent: only the text in the box is, when you press Match my CV.",
      "Where it goes. To Anthropic, whose models read it twice. Three search phrases drafted from it go to Voyage AI.",
      "Where you can work from. The country you live in is read from the CV on every match. It filters the search only while “Read it from my CV” is chosen and no country or region filter is on; otherwise it is not used, and your own choice is. The place used goes to Anthropic too, and a country or region also goes to this site’s own search server, with the three phrases.",
      "What is removed first. E-mail addresses, phone numbers and links, and the result says how many of each. Not your name or street address: delete those yourself if you prefer.",
      "What is stored: nothing of the CV. Not its text, not the result. Only counters (tokens, cost, time) and a scramble of your network address that changes daily, for the limit. The result lives in this tab: a reload loses it.",
    ]);
  });

  it("beside the button, for each count", () => {
    expect(leftLine(2)).toBe("3 a day per address · 2 left today");
    expect(leftLine(0)).toBe("3 a day per address · none left today. Back at 00:00 UTC.");
    expect(leftLine(null)).toBe("3 a day per address");
  });

  it("the count under the box: from 90 % of the limit, then the announcements", () => {
    expect(cvCount(13_499)).toBeNull();
    expect(cvCount(13_500)).toBe("13,500 of 15,000 characters");
    expect(cvCount(15_000)).toBe("15,000 of 15,000 characters");
    expect(cvCount(15_001)).toBeNull();
    expect(cvCountAnnouncement(13_499)).toBeNull();
    expect(cvCountAnnouncement(13_500)).toBe("1,500 characters left");
    expect(cvCountAnnouncement(14_200)).toBe("1,000 characters left");
    expect(cvCountAnnouncement(14_600)).toBe("500 characters left");
    expect(cvCountAnnouncement(15_000)).toBe("At the limit");
  });
});

describe("states 1 and 2: the CV box", () => {
  it("1 · empty, or only spaces", () => {
    expect(cvError("")).toBe("Paste your CV first: there is nothing to match yet.");
    expect(cvError(" \n\t ")).toBe("Paste your CV first: there is nothing to match yet.");
  });
  it("2 · over 15,000, counted as String.length", () => {
    expect(cvError("x".repeat(15_204))).toBe("15,204 characters: 204 over the limit of 15,000. Shorten it and match again.");
    expect(cvError("x".repeat(15_000))).toBeNull();
  });
});

describe("states 3 to 7: refused before the match", () => {
  it("3 · this address used its 3", () => {
    const r = refusalNotice({ reason: "rate_limited", action: "cv_match", scope: "ip", retryAt: MIDNIGHT }, ctx(false));
    expect(r.heading).toBe("Today’s matches are used up for this address.");
    expect(r.sentence).toBe("Each address gets 3 matches a day, because a match costs about $0.10 and this site runs on a fixed budget. Search still works.");
    expect(r.why).toEqual(["3 of 3 used · back at 00:00 UTC, in 9 h 12 min"]);
    expect(r.refuses).toBe(true);
    expect(r.action).toBeNull();
  });

  it("4 · the site used its 30, and the form for a refusal that counted", () => {
    const at = { reason: "rate_limited" as const, action: "cv_match" as const, scope: "global" as const, retryAt: MIDNIGHT };
    const r = refusalNotice(at, ctx(false));
    expect(r.heading).toBe("Today’s matches are used up for everyone.");
    expect(r.sentence).toBe("The site runs 30 matches a day in all, because a match costs about $0.10 and this site runs on a fixed budget. You did nothing wrong, and this did not use one of yours. Search still works.");
    expect(r.why).toEqual(["30 of 30 used across all visitors · back at 00:00 UTC, in 9 h 12 min"]);
    expect(refusalNotice(at, ctx(true)).sentence).toContain("You did nothing wrong, but this attempt counted as one of today’s 3.");
  });

  it("5 · the daily budget, with `counted` picking the second sentence", () => {
    const r = refusalNotice({ reason: "budget_exhausted", period: "day", resetsAt: MIDNIGHT }, ctx(false));
    expect(r.heading).toBe("Matching is paused until tomorrow.");
    expect(r.sentence).toBe("Today’s budget for model calls is spent. This did not use one of your matches. Search still works, with filters set by hand.");
    expect(r.why).toEqual(["$2 a day · back at 00:00 UTC, in 9 h 12 min"]);
    expect(refusalNotice({ reason: "budget_exhausted", period: "day", resetsAt: MIDNIGHT }, ctx(true)).sentence).toBe(
      "Today’s budget for model calls is spent. This attempt counted as one of today’s 3. Search still works, with filters set by hand.",
    );
  });

  it("6 · the monthly budget", () => {
    const r = refusalNotice({ reason: "budget_exhausted", period: "month", resetsAt: NEW_YEAR }, ctx(false));
    expect(r.heading).toBe("Matching is paused until 1 January.");
    expect(r.sentence).toBe("This month’s budget for model calls is spent. This did not use one of your matches. Search still works, with filters set by hand.");
    expect(r.why).toEqual(["$40 a month · back on 2027-01-01 at 00:00 UTC"]);
  });

  it("7 · the counter could not be reached: Try again, and `counted` said", () => {
    const r = refusalNotice({ reason: "unavailable", cause: "database" }, ctx(false));
    expect(r.heading).toBe("Matching is unavailable right now.");
    expect(r.sentence).toBe("The counter that enforces the limits could not be reached, so no match can start. Nothing was sent anywhere. Search still works. This did not use one of your matches.");
    expect(r.why).toEqual(["limits unreachable · no model was called"]);
    expect(r.action).toBe("try_again");
    expect(r.refuses).toBeUndefined();
    expect(refusalNotice({ reason: "unavailable", cause: "database" }, ctx(true)).sentence).toMatch(/This attempt counted as one of today’s 3\.$/);
  });

  it("7 · not configured: no Try again", () => {
    const r = refusalNotice({ reason: "unavailable", cause: "config" }, ctx(false));
    expect(r.sentence).toBe("This deployment is not set up to run matches, so none can start. Nothing was sent anywhere, and this did not use one of your matches. Search still works.");
    expect(r.why).toEqual(["not configured · no model was called"]);
    expect(r.action).toBeNull();
  });

  it("7 · a call over the cap: a fault of this site, no advice to shorten the CV (decision 1)", () => {
    const r = refusalNotice({ reason: "call_exceeds_budget", worstCaseUsd: "2.500000" }, ctx(false));
    expect(r.sentence).toBe(
      "One model call of this match would cost more than this site’s budget allows for a single call. That is a fault in this site, not in your CV. Nothing was sent anywhere. Search still works. This did not use one of your matches.",
    );
    expect(r.why).toEqual(["call refused: worst case $2.500000 is over the cap"]);
    expect(r.action).toBeNull();
    expect(r.sentence).not.toMatch(/shorter|shorten/i);
  });

  it("the server's message is the heading and the sentence, with no clock", () => {
    expect(refusalMessage({ reason: "rate_limited", action: "cv_match", scope: "ip", retryAt: MIDNIGHT })).toBe(
      "Today’s matches are used up for this address. Each address gets 3 matches a day, because a match costs about $0.10 and this site runs on a fixed budget. Search still works.",
    );
  });

  it("the “in 9 h” part: left out without a clock, or with one that can't be trusted", () => {
    expect(inTime(new Date(MIDNIGHT), NOW)).toBe(", in 9 h 12 min");
    expect(inTime(new Date(MIDNIGHT), new Date("2026-12-13T23:20:00.000Z"))).toBe(", in 40 min");
    expect(inTime(new Date(MIDNIGHT), null)).toBe("");
    expect(inTime(new Date(MIDNIGHT), new Date("2026-12-14T01:00:00.000Z"))).toBe("");
    expect(inTime(new Date("2027-03-01T00:00:00.000Z"), NOW)).toBe("");
  });
});

describe("state 8: cancelled", () => {
  it("says it usually counts, and gives no number: the page can't know how the match ends (#43)", () => {
    const c = cancelledNotice();
    expect(c.heading).toBe("Match cancelled.");
    expect(c.sentence).toBe("Your CV is still in the box. The cancelled match usually still counts as one of today’s 3: it goes on without you, and only some failures on our side give it back.");
    expect(c.why).toEqual([]);
  });
});

describe("state 9: search unavailable", () => {
  it("unavailable, counted", () => {
    const r = searchNotice("unavailable", SOME, ctx(true));
    expect(r.heading).toBe("The match could not run: search is unavailable.");
    expect(r.sentence).toBe(
      "The search service gave no usable answer, so there were no jobs to read your CV against. The first model had already read your CV, so this attempt counted as one of today’s 3. Your CV is still in the box.",
    );
    expect(r.why).toEqual(["search: unavailable · 3 searches, each that failed retried once · 2 left today", "removed before sending: 1 e-mail address · 1 phone number · 2 links"]);
    expect(r.action).toBe("try_again");
  });
  it("the request refused as malformed, with the count unknown", () => {
    const r = searchNotice("invalid_input", SOME, ctx(true, null));
    expect(r.sentence).toMatch(/Your CV is still in the box\. If filters are on, switch them off before you match again\.$/);
    expect(r.why[0]).toBe("search: the request was refused as malformed · a fault in this site or in the filters");
  });
  it("not counted (#179: the search service couldn't serve it): the sentence says so, in countedSentence's words", () => {
    expect(searchNotice("unavailable", SOME, ctx(false)).sentence).toBe(
      "The search service gave no usable answer, so there were no jobs to read your CV against. This did not use one of your matches. Your CV is still in the box.",
    );
  });
});

describe("state 10: no job found", () => {
  it("inside filters", () => {
    const r = noJobsNotice(true, false, SOME, ctx(true));
    expect(r.heading).toBe("No open job matched your CV inside these filters.");
    expect(r.sentence).toBe(
      "The three searches drafted from your CV found nothing inside these filters, so there was nothing for the second model to read. The first model had already read your CV, so this attempt counted as one of today’s 3. Switch a filter off and match again.",
    );
    expect(r.why[0]).toBe("0 jobs found by 3 searches · hybrid · 2 left today");
    expect(r.action).toBe("switch_off");
  });
  it("no filter on, words only", () => {
    const r = noJobsNotice(false, true, SOME, ctx(true));
    expect(r.heading).toBe("No open job matched your CV.");
    expect(r.sentence).toBe(
      "The three searches drafted from your CV found no job, so there was nothing for the second model to read. The first model had already read your CV, so this attempt counted as one of today’s 3. Search by meaning was unavailable, so the jobs were looked for by word matching only.",
    );
    expect(r.why[0]).toBe("0 jobs found by 3 searches · words only · 2 left today");
    expect(r.action).toBeNull();
  });
});

describe("states 11 to 13, 25, 26: reasons not written", () => {
  const frame = (what: string) => `The search found the 8 jobs closest to your CV, but ${what}. They are listed below with the passage that matched best. Nothing was retried, and this attempt counted as one of today’s 3.`;

  it("11 · refused, with and without a category", () => {
    const r = answerFailedNotice({ reason: "model_refused", category: null }, 8, SOME, opus, ctx(true))!;
    expect(r.heading).toBe("Couldn’t write the reasons this time.");
    expect(r.sentence).toBe(frame("the model declined to answer"));
    expect(r.why).toEqual(["claude-opus-5-5 declined · stop_reason “refusal”", "removed before sending: 1 e-mail address · 1 phone number · 2 links"]);
    expect(r.action).toBe("match_again");
    expect(answerFailedNotice({ reason: "model_refused", category: "cyber" }, 8, SOME, opus, ctx(true))!.why[0]).toBe("claude-opus-5-5 declined · stop_reason “refusal” · category cyber");
  });
  it("12 · timed out", () => {
    const r = answerFailedNotice({ reason: "timeout" }, 8, SOME, NO_CALLS, ctx(true))!;
    expect(r.sentence).toBe(frame("the model did not answer within 60 seconds"));
    expect(r.why[0]).toBe("the answer model · no answer after 60 s · the request was stopped");
  });
  it("13 · API error, and the connection failed", () => {
    expect(answerFailedNotice({ reason: "api_error", status: 529 }, 8, SOME, opus, ctx(true))!.why[0]).toBe("claude-opus-5-5 · API error, status 529");
    expect(answerFailedNotice({ reason: "api_error", status: null }, 8, SOME, opus, ctx(true))!.why[0]).toBe("claude-opus-5-5 · the connection failed");
    expect(answerFailedNotice({ reason: "api_error", status: 529 }, 8, SOME, opus, ctx(true))!.sentence).toBe(frame("the model’s API answered with an error"));
  });
  it("26 · not usable", () => {
    const r = answerFailedNotice({ reason: "invalid_output", detail: "no_text" }, 8, SOME, opus, ctx(true))!;
    expect(r.sentence).toBe(frame("the model’s answer could not be used"));
    expect(r.why[0]).toBe("claude-opus-5-5 · the answer held no text");
    expect(answerFailedNotice({ reason: "invalid_output", detail: "unexpected_stop" }, 8, SOME, opus, ctx(true))!.why[0]).toBe("claude-opus-5-5 · the answer stopped in a way this site does not handle");
  });
  it("25 · the budget ran out between the calls: no button, a sentence in its place", () => {
    const day = answerFailedNotice({ reason: "not_allowed", refusal: { reason: "budget_exhausted", period: "day", resetsAt: MIDNIGHT } }, 8, SOME, opus, ctx(true))!;
    expect(day.sentence).toBe(frame("today’s budget for model calls ran out before the second model could be asked"));
    expect(day.why[0]).toBe("$2 a day spent · the second model was not called · matching is back at 00:00 UTC, in 9 h 12 min");
    expect(day.action).toBeNull();
    expect(day.after).toBe("Matching is paused until tomorrow, so a new match cannot start now. Search still works, with filters set by hand.");
    const month = answerFailedNotice({ reason: "not_allowed", refusal: { reason: "budget_exhausted", period: "month", resetsAt: NEW_YEAR } }, 8, SOME, opus, ctx(true))!;
    expect(month.sentence).toBe(frame("this month’s budget for model calls ran out before the second model could be asked"));
    expect(month.why[0]).toBe("$40 a month spent · the second model was not called · matching is back on 2027-01-01 at 00:00 UTC");
    expect(month.after).toBe("Matching is paused until 1 January, so a new match cannot start now. Search still works, with filters set by hand.");
    const check = answerFailedNotice({ reason: "not_allowed", refusal: { reason: "unavailable", cause: "database" } }, 8, SOME, opus, ctx(true))!;
    expect(check.sentence).toBe(frame("the second model could not be asked, because this site’s budget could not be checked"));
    expect(check.why[0]).toBe("budget check failed · the second model was not called");
    expect(check.action).toBe("match_again");
  });
  it("one job, and not counted", () => {
    expect(answerFailedNotice({ reason: "timeout" }, 1, SOME, opus, ctx(false))!.sentence).toBe(
      "The search found the one job closest to your CV, but the model did not answer within 60 seconds. It is listed below with the passage that matched best. Nothing was retried, and this did not use one of your matches.",
    );
  });
  it("Match again, beside the button", () => {
    expect(matchAgainLine(2)).toBe("Uses 1 of your 2 left today. Your CV is still held in this tab.");
    expect(matchAgainLine(null)).toBe("Uses another of today’s 3. Your CV is still held in this tab.");
  });
});

describe("state 14: words only", () => {
  it("both reasons", () => {
    const r = wordsOnlyNotice("embedder-failed");
    expect(r.heading).toBe("Search by meaning was unavailable for this match.");
    expect(r.sentence).toBe("The jobs below were found by word matching on the three search phrases, so a job that says it in other words may be missing. The reasons are still read from each ad.");
    expect(r.why).toEqual(["The embedding provider failed on at least one of the three searches."]);
    expect(wordsOnlyNotice("no-embedder").why).toEqual(["No embedding provider is set up on this deployment."]);
  });
});

describe("state 23: slow, and the wait's words", () => {
  it("the slow note and the steps", () => {
    expect(WAIT_WORDS.slowHeading).toBe("Taking longer than usual.");
    expect(WAIT_WORDS.slow).toBe("Writing the reasons gives up 60 seconds after it started, and the page then shows the jobs without reasons. The whole match takes 90 seconds at the very most.");
    expect(WAIT_WORDS.slowAfterS).toBe(20);
    expect(WAIT_WORDS.steps(199).map((s) => s.name)).toEqual(["Reading your CV", "Searching 199 jobs", "Writing the reasons"]);
    expect(WAIT_WORDS.cancelNote).toBe("Cancelling stops the wait and brings back the form with your CV. The match usually still counts as one of today’s 3.");
  });
});

describe("state 24: the CV could not be read", () => {
  const frame = (what: string, counted = "This attempt counted as one of today’s 3.") =>
    `The match stops at its first step, where a small model drafts a profile and three search phrases from your CV: ${what}. No jobs were searched. Your CV is still in the box. ${counted}`;
  it("each failure", () => {
    const refused = profileNotice({ reason: "model_refused", category: "cyber" }, SOME, NO_CALLS, ctx(true))!;
    expect(refused.heading).toBe("Your CV could not be read this time.");
    expect(refused.sentence).toBe(`${frame("the model declined to read it")} The same text is likely to be declined again.`);
    expect(refused.why[0]).toBe("claude-haiku-5-5 declined · stop_reason “refusal” · category cyber · 2 left today");
    expect(refused.action).toBeNull();
    const timeout = profileNotice({ reason: "timeout" }, SOME, NO_CALLS, ctx(true))!;
    expect(timeout.sentence).toBe(frame("the model did not answer within 15 seconds"));
    expect(timeout.why[0]).toBe("claude-haiku-5-5 · no answer after 15 s · the request was stopped · 2 left today");
    expect(timeout.action).toBe("try_again");
    expect(profileNotice({ reason: "api_error", status: null }, SOME, NO_CALLS, ctx(true))!.why[0]).toBe("claude-haiku-5-5 · the connection failed · 2 left today");
    expect(profileNotice({ reason: "api_error", status: 529 }, SOME, NO_CALLS, ctx(true))!.why[0]).toBe("claude-haiku-5-5 · API error, status 529 · 2 left today");
    const details = { truncated: "cut off at its output limit", unexpected_stop: "stopped in a way this site does not handle", no_text: "it held no text", not_json: "not the expected format", schema: "not the expected fields" } as const;
    for (const [detail, words] of Object.entries(details)) {
      const r = profileNotice({ reason: "invalid_output", detail: detail as keyof typeof details }, SOME, NO_CALLS, ctx(true, null))!;
      expect(r.why[0]).toBe(`claude-haiku-5-5 · answer not usable: ${words}`);
      expect(r.sentence).toBe(frame("the model’s answer could not be used"));
    }
  });
});

describe("state 24, #43: a profile failure that gave the slot back says it did not count", () => {
  it.each([
    [{ reason: "timeout" } as const, "no answer after 15 s · the request was stopped · 3 left today"],
    [{ reason: "api_error", status: 529 } as const, "API error, status 529 · 3 left today"],
    [{ reason: "api_error", status: null } as const, "the connection failed · 3 left today"],
  ])("%j", (failure, why) => {
    const r = profileNotice(failure, SOME, NO_CALLS, ctx(false, 3))!;
    expect(r.sentence).toMatch(/Your CV is still in the box\. This did not use one of your matches\.$/);
    expect(r.sentence).not.toContain("counted");
    expect(r.why[0]).toBe(`claude-haiku-5-5 · ${why}`);
  });
});

describe("state 27: cut off", () => {
  it("unreached jobs: some, one, none", () => {
    const r = cutOffNotice(3);
    expect(r.heading).toBe("The answer was cut off.");
    expect(r.sentence).toBe("The model reached its output limit before it finished. It did not get to the last 3 jobs, and the last section it wrote may stop mid-sentence. Matching again uses another of today’s 3, and may be cut off again.");
    expect(r.why).toEqual(["stopped at the output limit of 8,000 tokens · stop_reason “max_tokens”"]);
    expect(cutOffNotice(1).sentence).toContain("It did not get to the last job, and the last section");
    expect(cutOffNotice(0).sentence).toBe("The model reached its output limit before it finished. The last section it wrote may stop mid-sentence. Matching again uses another of today’s 3, and may be cut off again.");
  });
});

describe("state 30: a fault of ours", () => {
  it("with and without `counted`", () => {
    const r = internalNotice(null);
    expect(r.heading).toBe("Something went wrong on our side.");
    expect(r.sentence).toBe("The match stopped on a fault in this site, not because of your CV. Your CV is still in the box, and nothing of it was stored. This site cannot tell from here whether the attempt counted as one of today’s 3.");
    expect(r.why).toEqual(["internal error · no detail is available"]);
    expect(r.action).toBe("try_again");
    expect(internalNotice(true).sentence).toMatch(/nothing of it was stored\. This attempt counted as one of today’s 3\.$/);
    expect(internalNotice(false).sentence).toMatch(/nothing of it was stored\. This did not use one of your matches\.$/);
  });
});

describe("state 31: what was removed", () => {
  it("both forms, each part only above 0", () => {
    expect(removedShort(SOME)).toBe("removed before sending: 1 e-mail address · 1 phone number · 2 links");
    expect(removedShort(NONE)).toBe("removed before sending: nothing. No e-mail address, phone number or link was found");
    expect(removedShort({ emails: 2, phones: 0, links: 1 })).toBe("removed before sending: 2 e-mail addresses · 1 link");
    expect(removedLong(SOME)).toBe("Removed before your CV was sent: 1 e-mail address, 1 phone number and 2 links. Everything else went as you wrote it, your name included.");
    expect(removedLong(NONE)).toBe(
      "Nothing was removed before your CV was sent: no e-mail address, phone number or link was found in it. That is not a check for personal details: your name, and anything written in a way the patterns miss, went as you wrote it.",
    );
  });
});

describe("the result's “not saved” notice", () => {
  it("with the count and the short removed line", () => {
    const r = notSavedNotice(2, SOME);
    expect(r.heading).toBe("This result is not saved.");
    expect(r.sentence).toBe("It lives in this tab: reload or leave the page and it is gone. Matching again uses another of today’s 3. Ads open in a new tab.");
    expect(r.why).toEqual(["2 of 3 left today", "removed before sending: 1 e-mail address · 1 phone number · 2 links"]);
    expect(notSavedNotice(null, NONE).why).toEqual(["removed before sending: nothing. No e-mail address, phone number or link was found"]);
  });
});

describe("browser-safe", () => {
  // The client components import words.ts and constants.ts; neither may pull a server module in.
  it("words.ts reaches only pure modules", () => {
    const seen = new Set<string>();
    const walk = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/["']server-only["']|from ["']node:|process\.env/);
      for (const m of src.matchAll(/^import (?!type )[^;]*?from ["'](\.[^"']+)["']/gm)) {
        const base = path.resolve(path.dirname(file), m[1]!);
        walk(`${base}.ts`);
      }
    };
    walk(path.resolve(__dirname, "words.ts"));
    expect([...seen].map((f) => path.relative(path.resolve(__dirname, "../../.."), f)).sort()).toEqual(
      ["lib/limits/rules.ts", "lib/llm/budget-rules.ts", "lib/llm/match/constants.ts", "lib/llm/match/redact.ts", "lib/llm/match/words.ts"].sort(),
    );
  });
});
