# Job-search MCP servers: does it exist, is it used? (2026-12-17)

**Summary**
1. **Exists, and the field is crowded.** The official MCP registry lists dozens of job-search servers, including at least 15 over public Greenhouse/Lever/Ashby boards, some covering "every Ashby board". *observed*
2. **Use is thin outside LinkedIn.** The one widely used server is a LinkedIn scraper (4,521 stars, 5,077 PyPI downloads/week). The ATS-board servers we could measure range from 0 to about 230 weekly installs. Most show no usage number at all. *observed*
3. **Vendors' MCP servers are for recruiters.** Ashby, Greenhouse and Lever (announced) serve hiring teams' own data. Indeed is the only big board with an official job-seeker MCP (beta, sign-in). LinkedIn has none. *observed*
4. **The gap is meaning-based search over all Ashby boards.** Every all-Ashby server we read matches keywords, and none returns CV-match reasons cited to the posting text. *observed for the servers read; judgment for the market.*
5. The biggest adjacent player isn't an MCP server: career-ops (89,202 stars), agent skills that scan Ashby/Greenhouse/Lever and score fit. *observed*

All numbers were seen on 2026-12-17 (GitHub via `gh api`, npm via api.npmjs.org for 2026-12-10..16, PyPI via pypistats.org).

## Servers

Stars/forks/issues are GitHub's counts. "n/v" = no usage number visible.

| Server | Data source | Main tools | Hosted / local | Last push | License | Usage signal (2026-12-17) |
|---|---|---|---|---|---|---|
| [stickerdaniel/linkedin-mcp-server](https://github.com/stickerdaniel/linkedin-mcp-server) | LinkedIn, scraped through your logged-in browser (Patchright) | `search_jobs`, `get_job_details`, `get_job_apply_url`, plus profiles, messages | Local (uvx) | 2026-12-17 | Apache-2.0 | 4,521★, 800 forks, 141 issues; PyPI `mcp-server-linkedin` 5,077/week, 37,689/month |
| [eliasbiondo/linkedin-mcp-server](https://github.com/eliasbiondo/linkedin-mcp-server) | LinkedIn scraping | `search_jobs`, `get_job_details`, people, companies | Local | 2026-10-24 | MIT | 228★, 41 forks |
| [borgius/jobspy-mcp-server](https://github.com/borgius/jobspy-mcp-server) | JobSpy scraper (LinkedIn, Indeed, Glassdoor, ZipRecruiter…) | `search_jobs` | Local | 2026-03-13 | none | 136★, 44 forks |
| [ArsenOria/tau-linkedin-job-research-mcp](https://github.com/ArsenOria/tau-linkedin-job-research-mcp) | LinkedIn through the user's Apify token | Bounded LinkedIn job search with evidence | Local stdio, v0.3 preview | 2026-11-13 | MIT | 117★, 2 forks |
| [hiddenjobs/job-search-mcp](https://github.com/hiddenjobs/job-search-mcp) | Own catalogue, Jobicy, WWR, RemoteOK, Himalayas, ITjobs (no Ashby) | 43 tools: search, CV library, applications; the assistant does fit evaluation | Hosted, OAuth (`hiddenjobs.dev/mcp`) | 2026-12-16 | MIT | 52★, 6 forks |
| [Himalayas-App/himalayas-mcp](https://github.com/Himalayas-App/himalayas-mcp) | Himalayas remote-job marketplace | 78 tools (12 public) | Hosted (`mcp.himalayas.app/mcp`) | 2026-12-04 | MIT | 22★; npm `@himalayas/mcp` 133/week |
| [folathecoder/adzuna-job-search-mcp](https://github.com/folathecoder/adzuna-job-search-mcp) | Adzuna API | `search_jobs`, salaries | Local | 2026-01-12 | MIT | 15★, 3 forks |
| [remotefirstjobs/remote-jobs-mcp](https://github.com/remotefirstjobs/remote-jobs-mcp) | Remote First Jobs (company career pages) | `search_jobs`, `get_job` | Local (npx), no key | 2026-12-15 | MIT | 0★; npm `@remotefirstjobs/mcp` 617/week |
| [smeet666/mcp-ashby](https://github.com/smeet666/mcp-ashby) ([registry](https://registry.modelcontextprotocol.io/v0/servers?search=mcp-ashby)) | Public Ashby job-board API, one company at a time | Resolve company, list openings, pay | Local (npm `mcp-ashby`) | 2026-12-17 | MIT | 0★; npm `mcp-ashby` 234/week |
| [AnshumanAtrey/ashby-jobs-search](https://apify.com/anshumanatrey/ashby-jobs-search) | 3,814 Ashby boards, 61,272 jobs (as of 2026-09-30) | Keyword search ("titles match by words, not by meaning") | Hosted on Apify MCP, needs an Apify token, $1.20 per 1,000 jobs | page updated 2026-11-03 | n/v | Apify: 19 total users, 2 monthly users |
| [3LeagueHQ/job-board-mcp](https://github.com/3LeagueHQ/job-board-mcp) | Greenhouse, Lever, Ashby, Workable, one employer per call | `search_jobs`, `get_job`, `list_company_jobs` | Next.js remote; README says not deployed | 2026-12-05 | MIT | 1★ |
| [adeolaoj/job-board-mcp](https://github.com/adeolaoj/job-board-mcp) | Greenhouse, Lever, Ashby for a chosen list of companies | `list_companies`, `search_jobs`, `get_job` | Local (uv) | 2026-11-03 | MIT | 0★, 1 fork |
| [Indeed MCP](https://docs.indeed.com/mcp) (official) | Indeed | Job search, job detail, get résumé, company data | Hosted, Indeed sign-in, beta | docs updated 2026-12-01 | Indeed ToS | n/v; listed as a [Claude connector](https://claude.com/connectors/indeed) |

The registry has many more servers with no visible usage, e.g. `app.datatoll/ats-job-boards`, `ai.cybernative/ats-jobs-watch`, `dev.pages.glitchbound-jobs/career-site-jobs` ("59,000+ companies"), `io.github.GeminiGeorge22/ashby-jobs-mcp`, `io.github.mrfentmen/ashby-mcp`, `com.matchlightai/matchlight` ("score them against your resumes"), `ai.jobero/job-search` (paid, tailored CVs). Source: [registry search "ashby"](https://registry.modelcontextprotocol.io/v0/servers?search=ashby&limit=100), [registry search "job"](https://registry.modelcontextprotocol.io/v0/servers?search=job&limit=100). *observed*

Not an MCP server, but the real comparison: [career-ops-hq/career-ops](https://github.com/career-ops-hq/career-ops). It has 89,202★, 16,190 forks and 738 issues, and was created 2026-04-04 (MIT). It runs agent skills (Claude Code, Codex, …) that scan Ashby/Greenhouse/Lever portals and score each job against your CV. Its opt-in "career-ops Map" searches postings from a 50,000+ company registry. *observed*

**Where usage could not be seen:**
- The official MCP registry exposes no install or call counts. *observed*
- Smithery's server search shows no usage numbers ([smithery.ai/servers?q=jobs](https://smithery.ai/servers?q=jobs)). Its "jobs" results were mostly generic connectors, e.g. `arcade/googlejobs` and `arcade/linkedin`. *observed*
- Indeed and the hosted registry servers publish no usage numbers.

## Official offerings from ATSs and job boards

- **Ashby:** an [official MCP server](https://docs.ashbyhq.com/mcp), beta, created 2026-06-22. It's for Ashby customers: an org admin enables it and each user signs in with per-user OAuth. Tools cover candidates, jobs, applications, interviews and stage moves. There's no public job-board search for job seekers. *observed*
- **Greenhouse:** [MCP launched 2026-05-07](https://www.greenhouse.com/newsroom/greenhouse-launches-mcp-giving-hiring-teams-a-governed-way-to-connect-ai-tools-to-greenhouse) for hiring teams. It exposes a subset of the Harvest API under permissions ([security FAQ](https://support.greenhouse.io/hc/en-us/articles/53944054829083-Greenhouse-MCP-security-FAQ)). There's no job-seeker search. *observed*
- **Lever:** a search snippet described a "Coming Soon", read-only MCP connector for customers. The page ([lever.co/customer/lever-mcp-connector](https://www.lever.co/customer/lever-mcp-connector)) returned 404 when fetched. *not verified*
- **Indeed:** an [official job-seeker MCP](https://docs.indeed.com/mcp), beta, with an Indeed account sign-in, listed in Claude's connector directory. It's the only big board with one. *observed*
- **LinkedIn:** we found no official MCP server or job-search connector. Third-party write-ups say the same ([mcpplaygroundonline](https://mcpplaygroundonline.com/blog/linkedin-mcp-server)). The popular servers scrape a logged-in session, against LinkedIn's terms. *observed (absence after search); judgment on ToS risk*
- Integration platforms (Composio, Zapier, Merge, StackOne, Arcade) wrap the Ashby *ATS* API for recruiters, not the public boards. *observed via [search results](https://composio.dev/toolkits/ashby)*

## Gaps (where jobs-rag would differ)

1. **Search by meaning across all Ashby boards.** The only all-Ashby server whose matching we could read (AnshumanAtrey) states it matches titles "by words, not by meaning". The per-company servers (smeet666, 3LeagueHQ, adeolaoj) need you to name the company first. We found none that embeds postings and ranks them by meaning. *observed for these; judgment that none exists, since we didn't read every registry entry.*
2. **CV match with reasons cited to the posting.** Every CV-related server we found either tailors or scores a résumé against one job (applyloop, maxcv, Matchlight), or leaves fit evaluation to the user's model (hiddenjobs). We found no server that returns match reasons quoting the job text. *observed for those read; judgment for the rest.*
3. **Free, keyless, hosted.** The all-Ashby option costs money per 1,000 jobs and needs an Apify token. Indeed's needs an account. A free hosted remote URL with no key is uncommon but not unique (3LeagueHQ, remotefirstjobs local). *observed*
4. **Demand is unproven for ATS-board MCPs.** The best measured ATS-board server is `mcp-ashby` (234 npm downloads/week), and the Apify all-Ashby actor has 2 monthly users. Demand shows up instead in career-ops (89k★) and LinkedIn scraping (5k/week). That suggests people want job search inside their agent, but through a full workflow or LinkedIn's inventory, not a bare ATS feed. *judgment, medium confidence.* A remote MCP with real weekly calls over Ashby data would change my mind.

## Sources (all fetched 2026-12-17)

- MCP registry API: https://registry.modelcontextprotocol.io/v0/servers?search=job / =ashby / =resume / =match
- GitHub repo metadata: `gh search repos` and `gh api repos/<owner>/<repo>` for each repo above
- npm downloads: https://api.npmjs.org/downloads/point/last-week/{@remotefirstjobs/mcp, mcp-ashby, @himalayas/mcp}
- PyPI downloads: https://pypistats.org/api/packages/mcp-server-linkedin/recent, …/open-greenhouse-mcp/recent (90/week; Greenhouse recruiter server, not job search)
- Apify actor page: https://apify.com/anshumanatrey/ashby-jobs-search
- Ashby: https://docs.ashbyhq.com/mcp
- Greenhouse: newsroom link above
- Indeed: https://docs.indeed.com/mcp
- Smithery: https://smithery.ai/servers?q=jobs
- career-ops README: https://github.com/career-ops-hq/career-ops
