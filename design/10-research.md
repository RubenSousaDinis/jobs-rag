# Design 10: CV match and parsed filters, research note

Written 2026-12-13 for the mock in [`10-match/`](10-match/index.html). Short on purpose.

**How to read the sources.** This round's task allowed no network calls, so **nothing below was opened
today**. Every source is cited **from memory**: the link is where I expect the page to be, and the
point is what I remember it saying. Treat each as a pointer to check, not as evidence. What the design
rests on instead is listed last: this repository's own code and spec, and the measurements.

This round made one design, not two directions: the task was to extend the system Rúben picked in
Design 07, not to choose a new one.

## What I drew on, and what I took

### A long wait with steps

- Nielsen Norman Group, "Response Times: The 3 Important Limits" (from memory):
  <https://www.nngroup.com/articles/response-times-3-important-limits/>
  - Past about 10 seconds people stop waiting attentively; they need to know the work is going on
    and roughly how long it takes.
  - **Taken:** an 8 to 20 second match says its usual length and its limit in words ("Usually 8 to
    20 seconds in all. It gives up at 60."), and says what can be done meanwhile.
- Nielsen Norman Group, "Progress Indicators Make a Slow System Less Insufferable" (from memory):
  <https://www.nngroup.com/articles/progress-indicators/>
  - A percentage bar suits work whose length is known; a looping animation tells nothing after a
    few seconds.
  - **Taken:** neither. The match has three real steps of very unequal length, so the page names
    the steps and shows real elapsed seconds on the running one. No bar, because any bar would be
    invented.

### A character limit on a large text box

- GOV.UK Design System, "Character count" (from memory):
  <https://design-system.service.gov.uk/components/character-count/>
  - The count can stay hidden until a threshold (a percentage of the limit) is passed; text over
    the limit is not cut, the message says by how much it is over; screen readers hear the count
    after a pause in typing, not on each key.
  - **Taken:** all three. Count from 90% of 15,000; no `maxlength`; "420 over the limit of 15,000".
- GOV.UK Design System, "Error message" (from memory):
  <https://design-system.service.gov.uk/components/error-message/>
  - Say what happened and how to fix it, beside the field.
  - **Taken:** PR 7's error line, with words that do both.

### A button that cannot act right now

- MDN, `aria-disabled` (from memory):
  <https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-disabled>
  - Unlike `disabled`, the element stays focusable, so a keyboard or screen-reader user can find it
    and learn why it does nothing.
  - **Taken:** when the day's matches are used up the button is `aria-disabled`, described by the
    line beside it, and pressing it moves the focus to the notice.

### Opening a source in place

- WAI-ARIA Authoring Practices, "Disclosure (Show/Hide)" (from memory):
  <https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/>
  - A button with `aria-expanded` that controls a region; the focus stays on the button.
  - **Taken:** each citation's source line is such a button. The number inside the sentence is not
    a control.
- WCAG 2.2, Understanding 2.5.8 "Target Size (Minimum)" (from memory):
  <https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html>
  - Targets inside a sentence are exempt, but a 24 px minimum applies elsewhere; this project holds
    44 px on phones.
  - **Taken:** the reason the control is a 44 px row under the line on a phone and not the 18 px
    number.

### Status messages

- WCAG 2.2, Understanding 4.1.3 "Status Messages" (from memory):
  <https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html>
  - **Taken:** step changes and the count are announced through one status region that exists
    before its text does (also PR 7's carried note in `docs/plan.md`).

### Losing unsaved work

- MDN, `beforeunload` (from memory):
  <https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event>
  - The browser shows its own wording; it is unreliable on mobile, iOS above all.
  - **Taken:** the guard is the second line of defence. The first is saying "This result is not
    saved" on the form, during the wait and at the top of the result, and opening ads in a new tab.

### Citations from the model

- Anthropic documentation, "Citations" and "Search results" (from memory; the local API reference in
  this environment does not cover the shape of a citation on a search result):
  <https://platform.claude.com/docs/en/build-with-claude/citations>,
  <https://platform.claude.com/docs/en/build-with-claude/search-results>
  - As I remember it, a citation on a search result names a range of that result's text blocks and
    carries their text. So what one citation covers depends on how the passages are cut into blocks.
  - **Taken:** numbers are per job and per passage; the opened source shows the whole cited text;
    passages are closed by default. Marked "to confirm" in the handoff (section 5.1, open question 1).

### Fonts

- SIL Open Font License 1.1 (from memory): <https://openfontlicense.org>
  - Fonts may be embedded and redistributed with their copyright notice and the licence.
  - **Taken:** the mock embeds the three typefaces so that it makes no request, with the copyright
    lines read from the font files. The licence's full text is not in the repository (open question 10).

## What the design actually rests on

- `docs/spec.md` §3.2, §8, §9, §11 and §20.5: the pipeline, the limits, what is stored.
- `design/07-search/handoff.md`, section 0 above all (item 8: the facts passage is never the ad).
- `src/lib/llm/parse/parse-query.ts`, `src/lib/limits/rules.ts`, `src/lib/limits/messages.ts`,
  `src/lib/llm/budget-rules.ts`, `src/lib/rag/search-schema.ts`: the real names, limits and failures.
- `design/10-match/measurements.txt`: every number the handoff quotes.

## Not looked at

Live job boards and other CV-matching products (no network, and most need an account); any real CV;
any real model output.
