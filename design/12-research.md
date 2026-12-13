# Design 12 research: pages that show a measurement, and pages that say what a site keeps

One page, for `/eval` and `/about`. Each link was fetched on 2026-12-13; what I describe is what the
page showed that day. "Take" is what Design 12 uses, "Leave" what it does not.

## Results pages

| Site | What it does well | Take | Leave |
|---|---|---|---|
| [Are we Turbo yet?](https://areweturboyet.com/) | The headline is a fraction in words, "8266 of 8266 next build tests passing (100%)", and under it one small mark per test | The headline number is written as "56 of the 57 right answers", not as a bare percentage. One strip of 20 cells per question plays the part of the per-test grid | A yes/no verdict ("Production: YES"). Nothing here is a pass |
| [Aider LLM leaderboards](https://aider.chat/docs/leaderboards/) | One row per run, one decimal on a percentage, and each row opens to the run's own facts: commit, date, counts of each kind of failure, the exact command | One decimal everywhere. Every run row carries its commit and date. The command that reproduces a row is on the page | Rows that open: a run here has few enough facts to show them all at once |
| [ARC Prize leaderboard](https://arcprize.org/leaderboard) | A missing score is a dash, never a zero. Verified and community results are kept apart | "—" with "no run yet" or "not recorded" for anything missing. The two series (real ads, synthetic ads) are never in one table | The scatter plot. Two rows of history do not make a chart |
| [SWE-bench](https://www.swebench.com/) | Each data set (Verified, Lite, Full…) is its own leaderboard | A new set of questions starts a new table; numbers from different questions never share a column | |
| [Epoch AI benchmarking hub](https://epoch.ai/benchmarks) | "Updated" date at the top; ±1 standard error on its own runs; the data is downloadable | The latest run's date and commit sit beside the headline. The page links the JSON it was rendered from | Error bars: this search is deterministic (the same commit gives the same numbers), so there is no run-to-run spread to draw |
| [A statistical approach to model evals](https://www.anthropic.com/research/statistical-approach-to-model-evals) (Anthropic) | Says a score without its sample size misleads, and that two systems are compared question by question, not total against total | Every percentage has its count beside it, and the page says what one answer is worth (1 of 57 = 1.8 points). A change between two runs names the questions that moved | Confidence intervals. With 30 hand-written questions I state the sample size and the weight of one answer instead of a formula few readers check |
| [METR: measuring AI ability to complete long tasks](https://metr.org/blog/2025-03-19-measuring-ai-ability-to-complete-long-tasks/) | The metric is defined in one plain sentence, then shown on one worked case. A banner says which figures are out of date | Each metric in two lines, then one question worked through: its right answers, where they ranked, what that does to each number | Its most important caveat sits in a figure caption. Here the caveat (synthetic ads score higher than real ones) is a notice directly under the numbers it qualifies |
| [Artificial Analysis: methodology](https://artificialanalysis.ai/methodology) | "On this page" list; one bold term per definition; inclusion and exclusion rules written out | A numbered list of the page's sections (in the margin on a desktop). The rule for what counts as a right answer is on the page | Methodology on a separate page: one page here, so the number and its limits cannot be read apart |
| [Braintrust: interpret evals](https://docs.braintrust.dev/guides/evals/interpret) | A comparison is ordered by which examples regressed | "What didn't work" entries name the questions that changed between the run before and the run after | A diff mode. It needs a client; these pages need no JavaScript |

## A privacy page in plain words

| Site | What it does well | Take | Leave |
|---|---|---|---|
| [Plausible: data policy](https://plausible.io/data-policy) | One row per thing, with an example and a purpose. The address rule is said concretely: a daily salt, "rotated and deleted every 24 hours", so visits cannot be followed across days | One row per kind of data, each with "Kept" or "Not kept" and one or two plain sentences. The address row says what the daily change is for | It points to another page for who else receives data. `/about` names both providers on the page, with what each receives |

## What follows from this for Margin

1. **The count is the claim.** "56 of 57" is in the main column in the sans; the division and what one
   answer is worth are in the margin in the machine's mono. Same split as a search result and its note.
2. **One visual, used three times.** A strip of 20 cells (the 20 results a question got back, the top 10
   set apart) in the worked example, on every question, and nowhere else. No chart: at 0 to 100% a
   1.8-point change is two pixels, and a cut axis would overstate it.
3. **Missing is not zero.** A mode without a run, a run saved before ranks were kept, a slot not decided
   yet: each has its own words.
4. **The caution sits under the number**, as the system's `notice`, not at the bottom of the page.
5. **No colour for good and bad.** Kept / Not kept and a change up or down are told by fill, border,
   sign and words, as verdicts are on the match page.
