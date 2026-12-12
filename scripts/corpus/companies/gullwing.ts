// Gullwing: invented. Security questionnaire and audit-readiness platform for B2B software
// startups. Fully remote, US-only, registered in Austin, Texas. Only customer-trust-engineer
// may name the audit report (needle E6); every other ad says "audits" or "security frameworks".
import type { CompanySpec, JobSpec } from "../types";

const remote = (location: "Remote" | "Remote (US)"): Pick<JobSpec, "location" | "address" | "isRemote" | "workplaceType"> => ({
  location,
  address: { country: "United States" },
  isRemote: true,
  workplaceType: "Remote",
});

const usd = (min: number, max: number) => ({ tiers: [{ title: "US", currency: "USD" as const, min, max }] });

export const gullwing: CompanySpec = {
  slug: "gullwing",
  urlSegment: "gullwing",
  style: { headings: "h3", boldInHeadings: true, lists: "li-p", paragraphAttr: true, spacer: true },
  about: `### Why Gullwing?

Every B2B software startup hits the same wall. The deal is nearly signed, and then the buyer's security team sends over a spreadsheet with 340 questions about encryption, access reviews, vendor management and incident response. Next month a different buyer sends a different spreadsheet. Gullwing answers them. We draft responses from a company's own policies and past answers, track which controls are really in place, and get a startup ready for its first audit without hiring a compliance team.

More than 2,100 startups use Gullwing, from four-person seed companies to Series C teams closing six-figure contracts. We're about 85 people, fully remote, and registered in Austin, Texas. We hire only people who live in the United States: our payroll, benefits and customer contracts are all built on that.

Our values fit on a sticky note. **Answer the question.** **Show the receipts.** **Leave it better than you found it.**`,
  benefits: `### What do you get?

- Medical, dental and vision for you and your dependents, with 100% of premiums covered
- A 401(k) with a 4% match that vests immediately
- Unlimited PTO with a 15-day minimum that your manager is measured on
- $1,500 to set up your home office, plus $100 a month toward internet and phone
- 16 weeks of paid parental leave for every parent
- $1,200 a year for books, courses and conferences
- One week a year all together in person, somewhere with good food

Gullwing is an equal opportunity employer. We do not make hiring decisions based on race, color, religion, sex, gender identity, sexual orientation, national origin, age, disability or veteran status. Need an accommodation during interviews? Just ask.`,
  jobs: [
    {
      key: "customer-trust-engineer",
      title: "Customer Trust Engineer",
      department: "Customer",
      team: "Trust Engineering",
      ...remote("Remote (US)"),
      compensation: usd(130000, 150000),
      body: `### What is a Customer Trust Engineer?

Half security engineer, half guide. Our customers are startups going through their first SOC 2 audit, usually with a CTO who has never seen a control matrix and a deal that depends on getting the report. You're the person on the call who has done this many times and can tell them, plainly, what matters and what doesn't.

You'll carry a book of around 40 accounts at a time, mostly companies between 20 and 200 people. You'll join a team of six Customer Trust Engineers and report to Dana, who ran security at two startups before joining us.

### What will you actually do?

- Run kickoff sessions where you map a customer's real infrastructure (cloud accounts, identity provider, code repository, laptops) to the SOC 2 trust services criteria
- Help them scope the audit sensibly. A 30-person company does not need the same controls as a bank, and we say so
- Review their evidence before the auditor does: access review exports, change management tickets, background check records, the vendor list nobody has updated since 2023
- Explain the difference between a Type I and a Type II report, and help them plan the observation window so it doesn't land on their busiest quarter
- Sit in on hard customer calls with buyers' security teams when a questionnaire answer gets challenged
- Turn what you see across dozens of customers into product feedback. The engineers building our evidence collectors want to hear from you every week

### Is this you?

- 4+ years in security engineering, IT, DevOps or security compliance at a software company
- You've been through at least one SOC 2 Type II audit from the inside, preparing evidence or answering auditor questions
- You can read a cloud IAM policy and know whether it does what the customer thinks it does
- You explain technical risk to founders without either scaring them or talking down to them
- You live in the US and can work roughly 9am to 5pm in a US time zone

### Bonus points

- ISO 27001 or HIPAA experience as well
- A security certification like CISSP or CISA (nice, not required)
- You've written scripts to pull evidence from APIs instead of taking screenshots

### What's the pay?

$130,000 to $150,000 base, depending on experience. This role has no commission and no quotas. You're measured on customers getting their reports on time and renewing with us.`,
    },
    {
      key: "senior-fullstack",
      title: "Senior Full-Stack Engineer",
      department: "Engineering",
      team: "Product Engineering",
      ...remote("Remote"),
      compensation: { ...usd(160000, 185000), equity: true },
      body: `### What's the job?

Security questionnaires are ugly. They arrive as spreadsheets with merged cells, as PDFs with fillable fields, as web portals behind logins, and as Word-style documents where every answer goes in a different coloured box. Our customers want to drop any of them into Gullwing, get a first draft of every answer in minutes, review it with their team, and send it back in the exact format it came in.

You'll build the product that makes that feel easy. You'll join the Questionnaires team: four engineers, a product manager and a designer, all remote across the US. Our engineering manager, Luis, has been here since we had eleven customers.

### What will you work on?

- **The importer.** Parsing a 900-row spreadsheet with hidden tabs and dropdown validations into clean questions, and writing the answers back without breaking the customer's formatting
- **The review workspace.** A collaborative editor where a CTO, a head of IT and a salesperson can work through 300 answers at once, with comments, assignments and a clear view of what changed since the last questionnaire from the same buyer
- **The answer library.** Each customer's approved answers, versioned, searchable, and linked to the policy or piece of evidence that backs them up
- **Speed.** Large questionnaires should load in under two seconds and stay responsive. Right now the biggest ones don't
- Working with our AI team, who generate the draft answers, on how suggestions show up in the interface and how people accept, edit or reject them

### How do we work?

We write short design docs before big changes and skip them for small ones. We ship to production 15 to 25 times a day behind feature flags. Every engineer joins customer calls a couple of times a month, because it is hard to build a good review workflow if you have never watched someone review. We have two core collaboration hours a day, 11am to 1pm Pacific, and the rest is up to you.

On-call is a one-week rotation about every seven weeks, with a stipend. Incidents are reviewed without blame, and fixes from those reviews get scheduled, not just written down.

### Our stack

- TypeScript everywhere: React on the front end, Node.js on the back end
- PostgreSQL as the main datastore, Redis for queues and caching
- A document pipeline in Python for the gnarly file formats
- Terraform and Kubernetes on a major cloud provider
- Our code review tool, our CI, and a lot of end-to-end tests that we try to keep fast

### Is this you?

- 6+ years building web products, with real depth on both the front end and the back end
- Strong TypeScript and React, and you're comfortable designing a PostgreSQL schema and reading a query plan
- You've built something collaborative, document-heavy or data-dense that people used for hours a day
- You care about the details a user feels: keyboard shortcuts, undo, not losing work when the connection drops
- You can take a fuzzy problem from a customer call to a shipped feature with little hand-holding
- You live in the US

### Nice to have

- Experience parsing or generating spreadsheet and document formats
- Experience with real-time collaboration (CRDTs, operational transforms, or a well-built locking scheme)
- Some background in security, compliance or B2B sales tools
- You've mentored other engineers and enjoy reviewing their code as much as writing your own

### How does hiring work?

1. A 30-minute call with our recruiter about you and the role
2. A 45-minute conversation with Luis about something you've built
3. A paid take-home (three to four hours, $400) on a small questionnaire-parsing problem, then a review of it together
4. A systems conversation and a values conversation with two people from outside the team

We aim to make a decision within three weeks of your first call.

### What's the pay?

$160,000 to $185,000 base, plus stock options. We share the band up front and we don't negotiate outside it.`,
    },
    {
      key: "ai-engineer",
      title: "AI Engineer, Questionnaire Automation",
      department: "R&D",
      team: "Applied AI",
      ...remote("Remote"),
      compensation: { ...usd(170000, 200000), equity: true },
      body: `### What problem are we solving?

A customer uploads a 280-question security questionnaire. Within three minutes, Gullwing should draft an answer to every question, grounded in that customer's own policies, previous answers and live evidence, with a citation for each claim and an honest "we couldn't find this" where the answer doesn't exist yet. Today we get about 71% of drafts accepted without edits. Customers tell us the remaining 29% is where the time goes, and a confident wrong answer about encryption at rest is far worse than a blank.

You'll own the system that does this. You'll join a team of three AI engineers and report to Mei, our head of AI, who previously built search for a legal research product.

### What will you work on?

- **Retrieval.** Each customer has a few hundred documents: policies, past questionnaires, architecture notes, auditor reports. Questions are phrased fifty different ways ("Do you encrypt customer data at rest?", "Describe your data-at-rest protections", "Storage encryption Y/N"). You'll improve how we find the right passage, with hybrid search, reranking and query rewriting
- **Generation.** Prompting and structured output so that drafts match the requested format (yes/no, free text, a 500-character limit), cite their sources, and decline when the evidence isn't there
- **Evaluation.** We have about 12,000 graded question-and-answer pairs from customers who agreed to share them. You'll extend that set, keep it honest, and make sure no change ships without a before-and-after number
- **Freshness.** When a customer updates a policy, every answer that depended on the old version should be flagged. That's partly an AI problem and partly a data-modelling one
- **Cost and latency.** We call a hosted large language model many thousands of times a day. You'll keep the bill sane and the drafts fast, with caching, batching and smaller models where they're good enough

### What does a good month look like?

You've shipped a reranking change that moves acceptance from 71% to 74%, shown on the eval set and then confirmed in production. You've found a class of questions (say, anything about subprocessors) where we're confidently wrong, written it up, and fixed half of it. You've sat in on two customer calls and come back with three new test cases. You've reviewed a teammate's eval methodology and found a leak.

### How we think about it

We'd rather show a blank than make something up. Every answer in the product shows where it came from, and customers can click through to the sentence in their own policy. Customer data never trains a shared model. Each customer's documents are retrieved only for that customer, and we test for leaks between tenants as part of the eval.

We are suspicious of demos. A change that looks great on five examples and has never met the full eval set doesn't get merged.

### Our stack

- Python for the AI services, with FastAPI and a job queue
- PostgreSQL with pgvector and full-text search, side by side
- A hosted LLM provider, plus a smaller open-weights model we run ourselves for classification
- Our own evaluation harness, with results tracked per change in a dashboard the whole company can see
- TypeScript and React on the product side, which you'll touch now and then

### Is this you?

- 5+ years as a software engineer, with at least two of them shipping features built on language models, search or ranking to real users
- Strong Python, and comfortable with SQL and with reading other people's TypeScript
- You've built an evaluation set from scratch and you know the ways one goes wrong
- You understand retrieval: embeddings, lexical search, and why you usually want both
- You write clearly. A lot of this job is explaining why a number moved
- You live in the US

### Nice to have

- Experience with document parsing: PDFs, spreadsheets, scanned forms
- Background in information retrieval or search relevance
- Familiarity with security or compliance language, or a willingness to learn it fast

### How we hire

A call with our recruiter, a conversation with Mei about a system you've built, a paid take-home where you improve a tiny retrieval pipeline and report what you measured ($400, about four hours), a review of it with two engineers, and a values interview. We give feedback at every stage.

### What's the pay?

$170,000 to $200,000 base, plus stock options.`,
    },
    {
      key: "account-executive",
      title: "Account Executive, Startups",
      department: "Go To Market",
      team: "Sales",
      ...remote("Remote"),
      compensation: { tiers: [{ title: "US", currency: "USD", min: 140000, max: 160000, ote: true }], commission: true },
      body: `### Who will you sell to?

Founders and CTOs at software startups between 10 and 150 people, usually the week after a big prospect asked them for security documentation they don't have. They're busy, a bit stressed, allergic to jargon, and they make decisions fast if you make it easy. Most of our pipeline is inbound. Your job is to turn a worried founder into a confident customer in about three weeks.

### What will you do?

- Run discovery, demos and pricing conversations, mostly on video, about 8 to 12 calls a day
- Work deals with an average contract value around $18,000 and a typical cycle of 20 to 35 days
- Bring in a Customer Trust Engineer when a prospect needs a straight technical answer about controls or audit scope
- Keep our CRM honest. Forecasts here are taken seriously, and sandbagging isn't a strategy
- Tell product what you're hearing. Several of our best features started as a note from a sales call

### Is this you?

- 2+ years closing new business at a B2B software company, with a record of hitting quota
- You've sold to technical buyers and you're happy saying "I don't know, let me find out"
- You're curious about security. You don't need to be an expert, but you'll learn what an access review is and why an auditor cares
- You can run a tight call: agenda, questions, next step, follow-up the same day
- You live in the US and can work US business hours

### How does the pay work?

OTE of $140,000 to $160,000 with a 50/50 split between base and commission, paid monthly, uncapped. Accelerators kick in above 100% of quota. You get a ramped quota for your first three months.

### What does ramp look like?

Week one is product, customers and security basics, with a lot of call shadowing. By week three you're running your own demos with a peer listening in. By the end of month two you're carrying a full pipeline. You'll report to Jordan, our head of sales, and work alongside seven other AEs.

### How do we hire?

A call with our recruiter, a conversation with Jordan, a mock discovery call where one of our AEs plays a nervous founder, and a values interview. About two weeks, start to finish.`,
    },
    {
      key: "sdr",
      title: "Sales Development Representative",
      department: "Go To Market",
      team: "Sales Development",
      ...remote("Remote (US)"),
      body: `### What's the job?

Start conversations with startups that are about to need us. You'll research companies that just raised a round or just landed their first enterprise customer, reach out to founders and CTOs with something worth reading, and book first meetings for our Account Executives.

### What will you do?

- Work your own list of about 300 target accounts a quarter
- Write short, specific emails. No templates with a first name swapped in
- Follow up on inbound sign-ups within an hour during your working day
- Book 12 to 15 qualified meetings a month once you're ramped

### Is this you?

- You've done six months or more in sales, recruiting, customer support or another job where you talk to strangers all day
- You write well and you're not scared of a phone call
- You want to be an AE in 12 to 18 months. We've promoted four SDRs to AE so far
- You live in the US

### What's the pay?

OTE $65,000 to $80,000: base plus monthly commission on meetings that turn into qualified opportunities.`,
    },
    {
      key: "head-of-marketing",
      title: "Head of Marketing",
      department: "Go To Market",
      team: "Marketing",
      ...remote("Remote"),
      body: `### Why now?

We've grown to more than 2,100 customers mostly through word of mouth, a free questionnaire template that keeps getting shared in founder group chats, and a sales team that picks up the phone. That got us here. It won't get us to the next stage. We need someone to build marketing into a function: a clear story, a working demand engine, and a brand that founders trust before they ever talk to us.

You'll report to our CEO, Rachel, and join the leadership team. You'll inherit a team of three: a content marketer, a demand generation manager (we're hiring that role now too) and a part-time designer. You'll have budget to grow it.

### What will you own?

- **Positioning.** Our category is crowded and full of fear-driven messaging. Find the story that's true, specific and different, and make every page, deck and email tell it
- **Pipeline.** Marketing sources roughly 60% of our new business today. Own that number, the targets behind it, and the plan to grow it without just spending more
- **Content.** Founders come to us for plain answers about security reviews and audits. Turn that into a content program people actually want: guides, templates, a newsletter, maybe a podcast if you think it's worth it
- **Brand.** We look a bit homemade. Lead a refresh that keeps the warmth and loses the clip art
- **Partnerships.** Venture firms, accelerators and auditors all send us customers. Build those relationships into a real channel
- **Measurement.** Attribution that the sales team believes, and a weekly report that leads to decisions

### Is this you?

- 8+ years in B2B software marketing, with at least two leading a team
- You've owned pipeline targets, not just brand or content
- You've marketed to technical buyers: developers, CTOs, IT or security people
- You can write. You'll edit everything that goes out for the first few months, and probably rewrite some of it
- You're comfortable with a small team and a hands-on role. Some weeks you'll be the one setting up the webinar
- You live in the US

### What we'd love

- Experience in security, compliance or developer tools
- You've taken a company from roughly $10M to $50M in annual revenue
- An opinion on what most security marketing gets wrong

### What does success look like after a year?

Our homepage explains what we do in one sentence. Marketing-sourced pipeline is up 50% with a cost per opportunity that stayed flat. Founders recognize the name before the sales call. Your team has grown to six and every person on it knows what they're measured on.

### How does hiring work?

A call with our recruiter, a conversation with Rachel, a working session where you critique our current positioning with two members of the leadership team, conversations with sales and product, and reference calls. We'll share compensation, including equity, on the first call.`,
    },
    {
      key: "demand-gen",
      title: "Demand Generation Manager",
      department: "Go To Market",
      team: "Marketing",
      ...remote("Remote"),
      body: `### What's the role?

Fill the pipeline with startups that are about to face their first security review. You'll own paid acquisition, lifecycle email and our webinar program, and you'll be measured on qualified opportunities, not clicks. You'll report to our Head of Marketing (we're hiring for that role at the same time, so you'll have a say in who it is) and work every day with sales.

### What will you do?

- Run paid search and paid social with a monthly budget of around $90,000, and make every dollar defend itself
- Build the nurture sequences for people who download our free questionnaire templates. Today they get one email and then nothing
- Launch a monthly webinar with auditors, founders and our own Customer Trust Engineers, and turn each one into a week's worth of content
- Set up and maintain lead scoring with sales, so AEs spend their time on companies that are ready to buy
- Own the funnel report: sign-ups, qualified leads, opportunities, closed deals, by channel, every Monday
- Run experiments with a hypothesis, a sample size and a written result, even when the result is "that didn't work"
- Keep a short list of what we won't do. No gated content for the sake of it, no scare tactics about breaches, no ten-email cadences

### Is this you?

- 4+ years in demand generation or growth marketing at a B2B software company
- Hands-on with paid channels, marketing automation and our kind of CRM. You've built the workflows yourself, not just briefed an agency
- Comfortable in a spreadsheet and with basic SQL, or willing to learn it quickly
- You've marketed to technical audiences and you know they can smell fluff
- You live in the US

### Nice to have

- Experience with product-led sign-ups alongside a sales team
- Familiarity with the security and compliance space
- You've worked with a small budget and a big target before

### What's the pay?

$120,000 to $140,000 a year. We publish the band so nobody has to guess, and we don't negotiate outside it.

### What happens after you apply?

A call with our recruiter, a conversation with our sales lead, a short exercise where you review one of our real campaigns and tell us what you'd change, and a values interview.`,
    },
    {
      key: "support-specialist",
      title: "Technical Support Specialist",
      department: "Customer",
      team: "Support",
      ...remote("Remote (US)"),
      body: `### What's the job?

Help customers when Gullwing doesn't do what they expected. Most tickets are about our integrations: an identity provider sync that stopped, a cloud account that we can't read, a questionnaire file that imported with the columns in the wrong place. You'll fix what you can, reproduce what you can't, and hand clean bug reports to engineering.

### What will you do?

- Answer around 30 tickets a day by email and in-app chat, with a first response under two hours
- Dig into logs and API responses to work out what went wrong
- Write and update help articles whenever you answer the same question twice
- Join a weekly triage with engineering to prioritize the bugs customers feel most

### Is this you?

- 1–2 years in technical support for a software product
- You know your way around REST APIs, JSON and permission settings in cloud tools
- You can explain an OAuth error to a non-technical founder without making them feel silly
- You live in the US and can work 9am to 6pm Central

### What's the pay?

$60,000 to $70,000, with a path to Customer Trust Engineer if you want it.`,
    },
    {
      key: "controller",
      title: "Controller",
      department: "G&A",
      team: "Finance",
      ...remote("Remote"),
      body: `### Why is this role open?

We've had a fractional accountant and an outside firm doing our books since day one. It's worked, but at 85 people and a growing number of annual contracts with real revenue recognition questions, we need our own Controller. You'll be our first full-time accounting hire and report to our VP of Finance, Ben.

### What will you own?

- **The close.** Get our monthly close from 15 business days down to 7, then hold it there
- **Revenue.** ASC 606 revenue recognition for annual and multi-year subscriptions, with some contracts that bundle onboarding services and audit-readiness packages
- **The audit.** Prepare for and manage our annual financial statement audit. Our last one was fine. We'd like the next one to be boring
- **Controls.** Build a sensible set of financial controls before we need them: approvals, segregation of duties, reconciliations that someone actually reviews
- **Tax and compliance.** Sales tax across the states where we sell, 1099s, state registrations for a remote team spread across 31 states, working with our outside tax advisors
- **Payroll and spend.** Partner with People on payroll accuracy, and own expense and card policy
- **Systems.** Our accounting software, billing system and spend tool talk to each other through a mix of integrations and manual exports. Make it cleaner

### Is this you?

- CPA, with 7+ years in accounting, including time in public accounting and at a SaaS company
- You've owned ASC 606 for subscription revenue and you can explain it to a salesperson
- You've built or rebuilt a close process at a company growing fast
- You're happy being hands-on. For the first year you'll do much of the work yourself, with help from our outside firm
- You live in the US

### Nice to have

- Experience preparing for a first financial statement audit
- Multi-state payroll and sales tax experience
- You've worked at a company selling to other startups, where collections can get interesting

### What's the process?

A call with our recruiter, a conversation with Ben, a working session on a sample revenue recognition scenario, and conversations with our CEO and Head of People. We'll talk compensation on the first call.`,
    },
    {
      key: "recruiting-coordinator",
      title: "Recruiting Coordinator (Contract)",
      department: "People",
      team: "Talent",
      employmentType: "Contract",
      ...remote("Remote"),
      compensation: { tiers: [{ title: "US", currency: "USD", min: 35, max: 42, interval: "1 HOUR" }] },
      body: `### What's the job?

We're hiring around 25 people over the next six months, and every candidate should have a smooth, well-run experience, whether or not they get an offer. You'll schedule interviews, prepare interviewers, send the take-home exercises, and keep our applicant tracking system accurate.

### What will you do?

- Schedule about 40 interviews a week across four US time zones
- Send candidates clear, friendly emails about what to expect at every stage
- Make sure interviewers have the brief and submit feedback within 24 hours
- Process payment for our paid take-home exercises
- Spot where candidates get stuck and suggest fixes

### Is this you?

- 1+ year of recruiting coordination, ideally at a tech company
- Organized to a fault, and you write emails people actually read
- Available 30 to 40 hours a week for six months, with a possible extension
- You live in the US

### What's the pay?

$35 to $42 an hour, paid as a contractor. This contract doesn't include our employee benefits.`,
    },
    {
      key: "product-manager",
      title: "Product Manager, Trust Center",
      department: "Product",
      team: "Trust Center",
      ...remote("Remote"),
      compensation: usd(150000, 175000),
      body: `### What is Trust Center?

A public page each customer hosts at their own address, where buyers can see their security posture before they ever send a questionnaire: which security frameworks they follow, their audit reports (behind an NDA click-through), subprocessors, uptime and recent policy changes. When a Trust Center works, the questionnaire never arrives. Customers with one see about 40% fewer inbound questionnaires, and close deals nine days faster on average.

Trust Center launched a year ago and about 600 customers use it. It's still a v1. You'll be its first dedicated product manager, working with a designer and four engineers, and you'll report to our VP of Product, Amara.

### What will you work on?

- **Access requests.** Today buyers request documents through a form and customers approve them by email. Make it a real workflow, with NDA signing, expiry and an audit trail
- **Live evidence.** Show buyers that controls are working right now, not just that a report was issued eleven months ago, without exposing anything the customer wouldn't want public
- **Analytics.** Tell customers which prospects viewed what, so their sales team knows who's serious
- **Pricing and packaging.** Work with sales on how Trust Center fits our plans. Right now it's bundled into everything, which may or may not be right
- Talking to both sides of the market: our customers who publish Trust Centers, and the buyers' security teams who read them

### Is this you?

- 4+ years in product management for B2B software, with at least one product you took from early adoption to real scale
- You've built something buyers and sellers both use, or another product with two very different audiences
- You're comfortable with a customer's security lead and with their head of sales, sometimes on the same call
- You make decisions with data where you have it and with clear reasoning where you don't, and you write both down
- You live in the US

### Nice to have

- A background in security, compliance or IT
- Experience with document sharing, e-signature or permissions-heavy products
- You've worked in a remote company and know how to run a product team in writing

### What's the pay?

$150,000 to $175,000 base salary. Where you land in the band depends on the experience you bring, and we tell you why.

### What does hiring look like?

A call with our recruiter, a conversation with Amara, a product exercise where you plan the next quarter for Trust Center using real (anonymized) usage data, a session with the team's designer and tech lead, and a values interview.`,
    },
  ],
};
