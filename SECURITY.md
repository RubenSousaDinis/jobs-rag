# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately, through GitHub's private vulnerability reporting: open the
repository's **Security** tab and choose **Report a vulnerability**. Don't open a public issue or
pull request for a security problem.

## In scope

- The web app (search, CV match, the eval and about pages, its API routes).
- The search service (`pnpm service`), the app's only way into the database.
- The crawler and the embedding pipeline that fill the corpus from public Ashby job boards.
- This repository's GitHub Actions workflows.

Out of scope: denial of service by volume, findings that need a compromised machine or stolen
keys, and issues in third-party services (Ashby, Voyage, Anthropic, Vercel, Neon), which should go to
those vendors.

## What to include

- What is affected (a URL, an endpoint, a file and line, a workflow).
- Steps to reproduce, and what an attacker gains.
- Any proof of concept, kept to the minimum that shows the problem. Please don't access other
  people's data, run automated scanners against the live app, or spend the app's API budget.

## What to expect

This is a one-person project. Reports are handled on a best-effort basis: you should get a first
reply within 7 days, and a note when a fix ships. There is no bug bounty.

## Takedown requests

This route is for employers who don't want their job board on the site. It is separate from
vulnerability reports, which stay private (above).

The issue is public: anyone can read it. You need a GitHub account to open one.

[Open an issue](https://github.com/RubenSousaDinis/jobs-rag/issues/new) that names the job board. Its
address on Ashby is enough. The board is blocked, and it and its jobs are removed within one crawl; the
crawl runs once a day. To remove one job and keep the rest, close or unlist it on Ashby: it leaves the
site at the next daily crawl.
