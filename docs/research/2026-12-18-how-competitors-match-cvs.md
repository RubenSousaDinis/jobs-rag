# How competitors match a CV against job postings

*Research for the CPO, 2026-12-18. Primary sources only (source code, first-party help, product and store pages). Every claim is marked* observed *(with link) or* judgment*.*

**Summary**
1. career-ops (open source, runs in the user's AI CLI) matches with an LLM prompt, not embeddings: a holistic 1–5 score over five dimensions, plus a requirement table that asks for verbatim JD quotes and the CV line as evidence. *observed*
2. Its quotes are an instruction to the model. Its eval harness checks only one field (`advertised_comp`) as a verbatim substring of the JD. The requirement quotes are type-checked, not checked against the text. *observed*
3. Jobright gives a match score from skills, experience, seniority and industry, explained by its assistant (Orion) with "Potential Gaps". It covers U.S. roles only and publishes no job-seeker price on a first-party page. *observed*
4. LinkedIn, Indeed, Teal and Simplify show checklists or keyword coverage: employer-set criteria (LinkedIn), self-confirmed qualifications (Indeed), or matched and missing keywords (Teal, Simplify). None quotes the posting sentence. *observed*
5. Where jobs-rag differs: its quotes are checked against the stored ad and link back to the sentence, it searches a corpus rather than scoring one pasted ad, and it publishes a retrieval eval. *judgment*
6. Where it doesn't: career-ops already pairs a JD quote with a CV line in the same table, and already reads Ashby boards. *judgment*

## 1. career-ops (github.com/career-ops-hq/career-ops)

At the time of reading: 89,343 stars, MIT, free. *observed* ([repo](https://github.com/career-ops-hq/career-ops))

**Data source.** The default scanner `scan.mjs` is "zero-token". It reads public ATS APIs and per-company parsers, and names the Greenhouse, Ashby (`api.ashbyhq.com/posting-api/job-board/{slug}`) and Lever endpoints. The user lists companies in `portals.yml`. *observed* ([modes/scan.md L5, L164–167](https://github.com/career-ops-hq/career-ops/blob/main/modes/scan.md)). A provider table covers dozens more boards and ATSs, Ashby included. *observed* ([docs/SUPPORTED_JOB_BOARDS.md](https://github.com/career-ops-hq/career-ops/blob/main/docs/SUPPORTED_JOB_BOARDS.md)). Since 2.0 there is also an opt-in shared "career-ops Map", described as "millions of job postings from tens of thousands of companies' job boards". The project says only the user's search filters (title-filter words, workplace type, country, date) are sent, "never your CV". *observed* ([README L190–202](https://github.com/career-ops-hq/career-ops/blob/main/README.md)). Discovery filters on job titles (`title_filter.positive/negative` keyword lists), not on CV similarity. *observed* ([scan.mjs ~L315–415](https://github.com/career-ops-hq/career-ops/blob/main/scan.mjs))

**Matching method.** The match is an LLM following a Markdown prompt ("mode"). I found no embeddings and no vector search in the matching path. *observed*, and the "none" part is *judgment* from the files I read. The score:
- "The evaluation scores five dimensions, integrated into one global score of 1-5". The dimensions are Match con CV, North Star alignment, Comp, Cultural signals and Red flags. Global is a "Holistic judgment integrating the five dimensions above (no arithmetic formula)". *observed* ([modes/_shared.md L79–88](https://github.com/career-ops-hq/career-ops/blob/main/modes/_shared.md))
- The bands come from `lib/score-action.mjs`: 4.5–5.0 Strong apply, 4.0–4.4 Apply, 3.0–3.9 Maybe ("Do not apply unless the user names a reason"), below 3.0 Skip. *observed* (same file, L92–103)
- The report has Blocks A–H. Block B, "Match with CV", is "One table, one row per significant JD requirement, mapped to exact evidence in the primary files (`cv.md` first…)". The columns are `Requirement | Importance | Match | JD signal | Evidence / gap`, with at most 12 rows. *observed* ([modes/oferta.md L191–217](https://github.com/career-ops-hq/career-ops/blob/main/modes/oferta.md))
- It runs in two passes: "Pass 1 — JD only" fills importance "before reading `cv.md`", and Pass 2 fills Match and Evidence. The stated reason is to stop the model inflating the importance of requirements the candidate meets. *observed* (oferta.md L198–204)
- Importance uses bands, not numbers: "A 0-100 integer advertises 101 distinguishable levels the evidence cannot support". *observed* (oferta.md L235)
- Optional zero-token pre-filters: `prescore.mjs` ("four regex and set-comparison signals over the JD text, config/profile.yml and cv.md", off by default) and `keyword-match.mjs` (ATS keyword coverage, "DIAGNOSTIC ONLY"). *observed* ([prescore.mjs header](https://github.com/career-ops-hq/career-ops/blob/main/prescore.mjs), [keyword-match.mjs header](https://github.com/career-ops-hq/career-ops/blob/main/keyword-match.mjs))

**Does it cite the job ad?** Partly. `JD signal` must be "a **verbatim** JD quote for `stated`". For `structural` it is a section reference, and for `inferred` it is "—". `Evidence / gap` is "the exact line backing a ✅, quoted from whichever primary file carries it". *observed* (oferta.md L216–217). It does pair a JD quote with a CV line, which is close to our idea. Three differences:
- The quotes are a prompt rule. The eval recorder's machine check tests only `advertised_comp` against the archived JD (`not verbatim in the archived JD`). `jd_signal` is only type-checked as `'string|null'`. *observed* ([evals/record-claude.mjs L113, L252–257](https://github.com/career-ops-hq/career-ops/blob/main/evals/record-claude.mjs))
- The output is a Markdown report in the user's repo, with the JD archived at the bottom. There is no link from a reason to the sentence on the live posting. *observed* ([batch/batch-prompt.md L658–660](https://github.com/career-ops-hq/career-ops/blob/main/batch/batch-prompt.md)). The usability conclusion is *judgment*.
- It scores one posting at a time against the CV. Ranking across a corpus comes from scanning by title first, then evaluating. *observed* (scan.md, oferta.md)

**Its eval.** It is a golden set for "cheap-model routing": does model X agree with a reference model's 1–5 score and archetype, within a ±0.5 tolerance. It does not measure retrieval quality. *observed* ([evals/README.md](https://github.com/career-ops-hq/career-ops/blob/main/evals/README.md))

**Model, CV, cost.** It runs inside Claude Code, Codex, OpenCode, Gemini/Antigravity, Grok, Qwen and others. It has standalone Gemini, Ollama and OpenAI-compatible scripts, and the eval fixtures name Claude Haiku/Sonnet/Opus. *observed* (README L263, L314, L606; `evals/fixtures/`). The CV is a local `cv.md`, along with `config/profile.yml` and `modes/_profile.md`. *observed* ([_shared.md L19–22](https://github.com/career-ops-hq/career-ops/blob/main/modes/_shared.md)). The software is free. The user pays their own model: subscription, API key, or free/local models. The README warns that an `ANTHROPIC_API_KEY` "takes precedence over your logged-in subscription". *observed* (README L599–603, [docs/RUNNING_ON_A_BUDGET.md](https://github.com/career-ops-hq/career-ops/blob/main/docs/RUNNING_ON_A_BUDGET.md)). **Regions:** global, set by which boards the user configures. *judgment*, from the provider list.

## 2. Jobright (jobright.ai)

- **Data source.** "We aggregate openings from leading boards, company career sites, and public listings". *observed* ([App Store listing](https://apps.apple.com/app/id6738236788)). The homepage claims "8,000,000+" total jobs and "400,000+" new today, and names no sources. *observed* ([jobright.ai](https://jobright.ai/))
- **Matching method.** "Match Score estimates how closely your background fits a job", using relevant experience, skills, seniority, industry and years of experience. Jobright calls it "a decision aid". *observed* ([AI Job Matcher page](https://jobright.ai/ai-job-match)). The App Store FAQ says the model "compares the skills, experience, and salary range in your resume with each job's requirements". *observed* (App Store). No first-party page says whether this is an LLM, embeddings or a trained ranker. That it is model-based, of some kind, is *judgment*.
- **Output.** A Match Score. The App Store listing presents it on a 0–100 scale (*observed*, from the fetched page summary, not a verbatim quote). Orion, the assistant, explains a score through "relevant experience, seniority, skills, potential gaps, and job highlights". "The Skill portion of the Match Score shows where your background aligns and where a gap may exist". An insights view shows skills, industry, seniority and years. *observed* ([ai-job-match](https://jobright.ai/ai-job-match))
- **Verifiable quotes?** No first-party page says reasons quote the posting. *observed* (absence). That they are model-written summaries is *judgment*.
- **Regions.** "Jobright currently lists U.S.-based roles only." *observed* (App Store)
- **Price.** The app is listed as "Free", and "Optional premium tools are clearly labeled inside the app". No first-party job-seeker price page was found (`jobright.ai/pricing` returned 404, and the pricing link is for employers). Prices quoted by third-party reviews are left out under the primary-sources rule. *observed*

## 3. Others (first-party pages only)

- **LinkedIn "How You Match".** A checklist of how "your education level, skills…" line up with the employer's "criteria they share when posting a job". "Premium members will also see their applicant rank". *observed* ([LinkedIn blog, 2018-05-14](https://www.linkedin.com/blog/member/career/introducing-how-you-match-on-linkedin-jobs)). The current help article ([a1462281](https://www.linkedin.com/help/linkedin/answer/a1462281)) is titled "How you match Premium feature" in search results, but it returned 404 to my fetch, so its current terms are **not verified**. Data: LinkedIn's own postings. It shows no quotes.
- **Indeed "Match Overview".** It "shows how your experience compares with a role's requirements" (skills, experience, licences, certifications). "A gap in match overview doesn't prevent you from applying". Indeed claims (US data) that applications meeting all listed qualifications "are 45% more likely to get hired". *observed* ([Indeed career guide](https://www.indeed.com/career-advice/finding-a-job/indeed-tips)). The user ticks a checkmark or X per qualification, and answers feed "Dados correspondentes" (Matching data). *observed* ([Indeed Help Center](https://www.indeed.com/help/job-seekers/articles/29271461896077-adding-or-editing-profile-preferences), served in Portuguese). So the match is partly self-declared. Free. No quotes.
- **Teal "Job Matcher".** Keyword coverage of a resume against one saved or pasted job: green (on the resume), yellow (in the master resume but toggled off), red (missing). Free users see a limited keyword set, Teal+ users unlimited. *observed* only through search snippets of [help.tealhq.com](https://help.tealhq.com/en/articles/12060992-using-the-job-matcher). Teal blocked my direct fetch (403), so the free limit and the Teal+ price are **not verified**.
- **Simplify.** "Keywords Match" is the "Coverage of terms extracted from one target job description", shown as e.g. "6 out of 10 (60%)" with matched and missing keywords. "Resume Score" blends this with content and format checks ("not a simple average"). *observed* ([help article](https://help.simplify.jobs/en/articles/2175778-understand-resume-score-and-keyword-matching)). Job matches rank against profile and preferences. "Partial fit" marks a match shown because preferences were widened. Sources: "100,000+ company career sites, updated hourly". Simplify+ "offers additional AI features", with no price stated. *observed* ([ai-job-search](https://simplify.jobs/ai-job-search))

## Comparison

| | Data source | Matching method | Output | Reasons quote the ad? | Regions | Price to user |
|---|---|---|---|---|---|---|
| **jobs-rag** | Ashby boards | Retrieval + LLM match answer | Matched jobs, each reason = ad sentence + CV line | Yes, checked against the stored ad, linked | Where Ashby boards are | Free |
| **career-ops** | User-listed ATS APIs (incl. Ashby) + opt-in shared Map | LLM prompt, holistic 1–5 over 5 dimensions; regex/keyword pre-filters | Markdown report A–H, Block B requirement table | Asked for (verbatim JD + CV line); not machine-checked | Any configured board | Free software; user pays the model |
| **Jobright** | Aggregated boards + career sites | Undisclosed model on skills/experience/seniority/industry | Match score (0–100 per store page), Orion explanation, gaps | Not stated | U.S. only | App free; premium price not public |
| **LinkedIn** | LinkedIn postings | Profile vs employer-set criteria | Checklist; applicant rank (Premium) | No | Global | Free / Premium |
| **Indeed** | Indeed postings | Profile + self-confirmed qualifications | Match Overview checklist | No | Global | Free |
| **Teal** | User-saved or pasted job | Keyword coverage | Colour-coded keywords | No (keywords only) | n/a | Free / Teal+ (not verified) |
| **Simplify** | 100k+ career sites | Keyword coverage; preference ranking | % keywords, matched/missing | No (keywords only) | Not stated | Free / Simplify+ (price not stated) |

Cells for career-ops, Jobright, LinkedIn, Indeed, Teal and Simplify are *observed* per the sections above, except where marked "not verified" or "not stated". The jobs-rag row is our own spec.

## Where jobs-rag is actually different, and where it isn't (*judgment*)

**Different:**
- **The quote is guaranteed, not requested.** career-ops asks the model for verbatim quotes but checks only one field. If jobs-rag rejects any reason whose quote is not an exact substring of the stored ad, and links to it, that is a real and demonstrable difference. It only holds if we enforce it in code and show the check.
- **Search over a corpus in plain language.** Teal, Simplify's keyword score and career-ops's evaluation score one ad at a time. Jobright, LinkedIn and Indeed rank a corpus but explain with checklists or summaries.
- **A public retrieval eval.** None of these publishes retrieval quality. career-ops publishes a model-agreement eval, which measures a different thing.
- **Zero setup.** career-ops needs a CLI, a model and config files. jobs-rag is a web page.

**Not different:**
- Pairing a JD quote with a CV line is already in career-ops Block B, used by an 89k-star audience. We should not claim we invented it, only that ours is verified and clickable.
- career-ops already reads Ashby's public posting API, so Ashby coverage alone is not a moat.
- Every product hedges the score ("decision aid", "doesn't prevent you from applying"). Our edge is checkability, not a more accurate number. We have no measurement that our match is more accurate.
- Jobright is U.S.-only and LinkedIn/Indeed have their own postings. Our Ashby-only corpus is narrower than all of them except Teal.
