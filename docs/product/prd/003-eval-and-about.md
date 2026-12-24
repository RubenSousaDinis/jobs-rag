# PRD 003: Eval and about pages on real data

Status: **built** (PRs 12a–12c) and showing the fixture series only. Open: the real-snapshot rows
(PR 6b on a slim gold set: 15 questions, top 5 of hybrid, ~45 min of Rúben's labelling; decision 2026-12-17), the site facts (takedown contact), the deployment.
Spec §3.3, §3.4, §10. Design: `design/12-eval-about/`.

- **User and job:** a learner (or a job seeker) wants to know whether the search is any good, and
  how anyone would know. An employer wants to know where the data comes from and how to take a job down.
- **Flow:**
  1. From any page's footer, they open `/eval`: the headline numbers (recall@10, hit@10, MRR) with the
     count behind each, the gold set's makeup, one row per run, each question's ranks for the latest
     run, and "what didn't work".
  2. `/about`: what it is, where the data comes from, "not affiliated with Ashby", what happens to a
     CV and a search sentence, each provider's retention terms, the takedown contact, the repository.
- **Acceptance criteria** (deployed app, 360 and 1280 px, light and dark):
  - [ ] `/eval` shows at least one row on the **real snapshot**, labelled apart from the fixture series,
        with the date, the commit, and how many questions it rests on (15 at first), said plainly
        next to the headline number.
  - [ ] Each metric has a worked example a non-specialist can follow.
  - [ ] "What didn't work" lists at least rerank, contextual retrieval and every variant 6b measured (variants not measured on the slim set are not
        claimed either way).
  - [ ] The per-question table scrolls inside itself at 360 px; the page does not.
  - [ ] `/about` gives employers a working takedown route: a GitHub issue, with a line saying it is public;
        and links each provider's terms.
  - [ ] Nothing on either page says "Ashby" in a way that suggests a partnership.
- **States:** no real row yet → the fixture series alone with a line saying the real one is coming
  (acceptable before launch only); a site fact unset → the fallback words (fails acceptance for the
  takedown contact).
- **Out of scope:** the citation-support eval (PR 14, after 01-26), compare modes (18).
- **After launch we'll know it worked when:** anyone can open `/eval` and every number
  on it traces to a saved row in git; checked on 01-26.
- **Issue:** #72
