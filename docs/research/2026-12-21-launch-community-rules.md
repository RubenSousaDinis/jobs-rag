# Launch communities: posting rules for jobs-rag

Researched 2026-12-21 for the 2027-01-15 (Friday) launch. Every fact is dated 2026-12-21.
**Observed** = read on the primary page at the URL given. **Unknown** = the primary page could not
be read. Where only a secondary source (a search result, a mirror, a blog) said something, it is
marked *secondary, unverified*. Do not treat it as the rule.

**Reddit could not be read.** Every Reddit page failed: `www.reddit.com` and `old.reddit.com`
through the fetch tool ("unable to fetch"), the `about/rules.json` endpoint (HTTP 403), and the
browser extension ("not allowed due to safety restrictions"). All eight subreddits below are
therefore **unknown** on primary evidence. Someone has to read each sidebar, rules page and pinned
posts in a logged-in browser before posting there.

## Summary

| Community | Own project allowed? | Form | Removal risks | Link |
|---|---|---|---|---|
| Hacker News, Show HN | Yes (observed) | Dedicated post, title starts "Show HN" | Landing page, not ready to try, signup barrier, "quickly-generated one-off", asking friends to upvote or comment, using HN mainly for promotion | [showhn](https://news.ycombinator.com/showhn.html), [guidelines](https://news.ycombinator.com/newsguidelines.html) |
| r/cscareerquestionsEU | Unknown | Unknown | Unknown | [rules](https://www.reddit.com/r/cscareerquestionsEU/about/rules) (not readable) |
| r/cscareerquestions | Unknown | Unknown | Unknown (*secondary:* the CAD spinoff, which copies its rules, removes self-promotion and "check out this site" posts) | [rules](https://www.reddit.com/r/cscareerquestions/about/rules) (not readable) |
| r/MachineLearning | Unknown | Unknown (*secondary:* `[P]` title tag, and a recurring "[D] Self-Promotion Thread") | Unknown | [rules](https://www.reddit.com/r/MachineLearning/about/rules) (not readable) |
| r/LocalLLaMA | Unknown | Unknown (*secondary, wiki mirror:* at most 10% self-promotion, disclose affiliation, 10 karma to comment, 5 subreddit karma to post) | Unknown. Also a topic risk: our app calls hosted Claude and Voyage APIs, not local models | [rules](https://www.reddit.com/r/LocalLLaMA/about/rules) (not readable) |
| r/learnmachinelearning | Unknown | Unknown (*secondary:* weekly "Project Showcase Day" thread) | Unknown | [rules](https://www.reddit.com/r/learnmachinelearning/about/rules) (not readable) |
| r/RAG | Exists (*secondary:* mirrors list it as r/Rag); rules unknown | Unknown (*secondary:* has "RAG Hut", a community site to list RAG projects) | Unknown | [rules](https://www.reddit.com/r/Rag/about/rules) (not readable) |
| r/SideProject | Unknown | Unknown (*secondary, conflicting:* one guide claims a Friday promo thread) | Unknown | [rules](https://www.reddit.com/r/SideProject/about/rules) (not readable) |
| r/devpt (Portugal) | Unknown, including whether r/devpt is the main PT dev subreddit | Unknown | Unknown | [rules](https://www.reddit.com/r/devpt/about/rules) (not readable) |
| dev.to | Yes, as an article that informs (observed) | Full article on DEV, not a link out | Posts made "primarily for the purposes of promotion or creating backlinks", link-only posts; "spammy, overly promotional" posts get their visibility reduced | [terms §11](https://dev.to/terms), [moderation](https://dev.to/devteam/community-moderation-and-support-on-dev-7me) |
| Lobsters | Only after 70 days as a member, and under a quarter of activity (observed). Invite required | Story with the `show` tag (new users can't use it) | Careers are explicitly off-topic, so a job-search tool is at risk; a RAG lesson may fit better | [about](https://lobste.rs/about) |
| Product Hunt | Products people can use: yes. Free or open-source is not addressed (observed) | Personal account (company accounts can't post); self-hunting is fine; scheduled 1 to 30 days ahead | Asking for upvotes, paid upvotes or comments, fake accounts, spam; "dropping a link" in communities you've never posted in | [launch guide](https://help.producthunt.com/en/collections/19793093-launch-guide) |

## Notes

### Hacker News, Show HN (observed)

From <https://news.ycombinator.com/showhn.html>:
- Show HN is for something you made that other people can try. It must be your own work, and you
  must be around to discuss it. Early-stage work is fine.
- Off-topic: blog posts, newsletters, lists and other reading material. So the lessons alone don't
  qualify. The live app is what to post.
- Not allowed: landing pages, fundraisers, work that isn't ready for users, and routine feature
  updates.
- Make it easy to try, "ideally without barriers such as signups or emails". Having no account
  helps us here.
- "Don't post quickly-generated one-offs; anybody can do that now." This is aimed at AI-built
  projects. jobs-rag is built by agents, so the post should show the depth: the eval, the lessons
  and the corpus size.
- "Please don't ask friends to upvote or comment."
- Mechanics: start the title with "Show HN". The post appears on /shownew and moves to /show once it
  clears a small points threshold.

From <https://news.ycombinator.com/newsguidelines.html>:
- It's fine to post your own work part of the time, but HN shouldn't be used mainly for promotion.
- "Don't solicit upvotes, comments, or submissions."
- Titles: no uppercase or exclamation points for emphasis, and no editorializing.
- An account that has only ever posted its own project matches the "primarily for promotion"
  pattern. The guidelines set no karma or account-age minimum.

### Reddit (all unknown)

All pages failed to load (see above). Secondary hints, unverified: r/MachineLearning probably wants
`[P]` posts or its self-promotion thread; r/learnmachinelearning has a showcase thread; r/LocalLLaMA
has a 1-in-10 self-promotion guideline and karma minimums. Product Hunt's own guide (observed) warns
against dropping links in communities you haven't posted in, which fits Reddit too.

### dev.to (observed)

- Terms §11: users make a good-faith effort to share content that is "not designed primarily for
  the purposes of promotion or creating backlinks". Posts "may not merely reference an external link
  that contains the full post". Affiliate links must be disclosed.
- Moderation page: "Articles on DEV are not a place to sell your product". Trusted users can reduce
  the visibility of "spammy, overly promotional, or unhelpful" posts.
- Fit: publish a full lesson (for example, hybrid search with measured results) on DEV, with the app
  as context. A launch announcement that only links out is at risk.
- <https://dev.to/code-of-conduct> says nothing about self-promotion.

### Lobsters (observed, <https://lobste.rs/about>)

- Invite-only. Invites come from existing members, and the page suggests talking to someone you
  recognize from the site.
- New users (first 70 days) can't submit self-promo, can't use the `show` tag, and can't submit
  links to domains that haven't been submitted before. A new `*.vercel.app` or custom domain would
  be blocked.
- Self-promo should be "less than a quarter of one's stories and comments in the last year".
- Careers and entrepreneurship are explicitly off-topic.
- Conclusion: not viable on 2027-01-15 unless Rúben already has an account more than 70 days old.

### Product Hunt (observed, help center launch guide)

- [How to post](https://help.producthunt.com/en/articles/479557-how-to-post-a-product): needs a
  personal account (company accounts can't post) and posting access for new accounts. No hunter is
  needed.
- [What gets featured](https://help.producthunt.com/en/articles/17734341-2-what-kind-of-products-get-featured):
  "products people can use", new or with a major update, and something people can try. Featuring is
  an editorial decision. Free and open-source products aren't mentioned either way.
- [Launch date](https://help.producthunt.com/en/articles/17734355-3-set-your-goals-and-pick-your-launch-date):
  launches go live at 12:01 AM Pacific and run until midnight Pacific, which is 08:01 in Lisbon in
  January. Scheduling is 1 to 30 days ahead. Weekdays bring more traffic and more competition;
  weekends "can suit smaller teams and side projects". Fridays aren't mentioned.
- [Promotion](https://help.producthunt.com/en/articles/17734384-5-how-to-promote-your-launch-and-what-to-avoid):
  "Never ask for upvotes". Paying for upvotes or comments can get the launch removed and the
  account banned.

### Best day and time for Show HN

- HN publishes no guidance on timing (neither page mentions it).
- The one dataset study read with its method shown is
  [chanind, 2019](https://chanind.github.io/2019/05/07/best-time-to-submit-to-hacker-news.html).
  It covers all HN stories from 2018-01 to 2019-05 in the BigQuery public dataset, not Show HN. Its
  metric is the share of posts reaching 50 or more points. Best slot: Sunday 06:00 UTC, about 2.5x
  likelier than Wednesday 09:00 UTC. Its conclusion is that low-activity times (weekends) are best,
  though front-page posts then get fewer views. The SQL is shown, and the code is at
  github.com/chanind/hn_post_time_analysis. The data is seven years old.
- A Show HN-specific study by Myriade, cited by search results (157k Show HN posts, Sunday best,
  12:00 UTC peak), could **not** be verified. Its URL returned unrelated content.
- Everything else found is blog opinion, and it conflicts (weekend vs. midweek).
- Implication for a Friday launch: no primary source says Friday is good or bad for Show HN. Our
  stated date was chosen for other reasons.
