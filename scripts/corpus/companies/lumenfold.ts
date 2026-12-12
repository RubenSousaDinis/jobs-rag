// Lumenfold: invented. Contract-review software for in-house legal teams, New York (Flatiron) with a
// small London office. Voice: polished, precise, lawyerly, mildly witty, footnote-ish asides.
import type { CompanySpec } from "../types";

export const lumenfold: CompanySpec = {
  slug: "lumenfold",
  urlSegment: "lumenfold",
  style: { headings: "h2", boldInHeadings: true, lists: "li-p", paragraphAttr: true, spacer: true },
  about: `## About Lumenfold

Lumenfold reads contracts so that in-house lawyers need not read the same indemnity clause for the four-hundredth time. A counterparty sends over an NDA or a master services agreement; Lumenfold compares it, clause by clause, against the legal team's own playbook (what they accept, what they redline, what goes to the general counsel) and returns a marked-up draft with its reasoning shown. The lawyer decides. We simply make sure their judgement is spent on the clauses that deserve it.

We were founded in 2021 by two former in-house lawyers and the engineer who had been made to listen to their war stories. Around 300 legal teams now use Lumenfold, from the sole counsel at a forty-person startup to departments of ninety lawyers across four continents.

We are about 110 people. Most of us work from our office in Flatiron, New York, three days a week (Tuesday to Thursday); a smaller team sits in London. We take precision seriously, and ourselves somewhat less so.`,
  benefits: `## Benefits, Summarised

(Our counsel would like it noted that the following summarises, rather than constitutes, our benefit plans. So noted.)

- Medical, dental and vision cover: 100% of premiums for you and 80% for dependants in the US; private medical cover and a 7% pension contribution in the UK
- A 401(k) with a 4% match that vests immediately (US)
- 20 days of vacation plus a winter shutdown between Christmas and New Year in the US; 25 days plus bank holidays in the UK
- 16 weeks of fully paid parental leave, for any parent
- A $1,500 annual learning budget; for our lawyers, CLE and bar fees are covered on top
- Lunch in the office on in-office days, and a commuter benefit

Where a role carries an annual bonus, it is paid each February against company and individual goals. Lumenfold is an equal opportunity employer, and we will gladly make adjustments at any stage of the interview process: simply ask.`,
  jobs: [
    {
      key: "senior-engineer-clause-parser",
      title: "Senior Software Engineer, Clause Parser",
      department: "Engineering",
      team: "Document Intelligence",
      location: "New York, NY",
      address: { locality: "New York", region: "New York", country: "United States" },
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "NYC", currency: "USD", min: 185000, max: 215000 }], bonus: true, equity: true },
      body: `## The Role

Before Lumenfold can tell a lawyer that clause 9.2 caps liability at fees paid in the preceding twelve months (and that their playbook says twenty-four), something has to know that 9.2 is a clause, that it belongs to section 9, that "the Fees" refers to a definition on page three, and that the sentence beginning "Notwithstanding the foregoing" quietly overrides half of section 11. That something is the clause parser.

The parser takes whatever arrives (a clean word-processor file, a PDF exported from a scan of a fax, a redline with four layers of tracked changes from three law firms) and produces a structured document tree: numbered clauses, cross-references resolved, defined terms linked to their definitions, and exceptions attached to the provisions they modify. Every model and every rule downstream depends on that tree being right.

## Why the Parser Is Written in OCaml

The parser is written in OCaml, and has been since our first engineer wrote it in 2021. Contract structure is a recursive, exception-riddled grammar, and algebraic data types with exhaustive pattern matching catch a remarkable number of our mistakes at compile time. It is about 45,000 lines today, compiled natively, and parses a 60-page agreement in roughly 80 ms. The rest of our backend is Python and TypeScript; the parser talks to them over a small, well-typed service boundary.

We do not require prior OCaml experience. We do require that you have written serious code in a statically typed functional language (OCaml, Haskell, F#, Scala, Rust used in a functional style) and that the prospect of more of it pleases you.

## What You Will Work On

- **Numbering, in all its creativity.** Contracts number clauses as 1.1(a)(ii), as Article IV Section 3, as bare paragraphs with bold run-in headings, and occasionally all three in one document. We handle most of it; the long tail is where you come in.
- **Cross-reference resolution.** "Subject to Section 12.3 (other than clause (b) thereof)" must resolve to exactly the right text, even after the counterparty has renumbered section 12.
- **Tracked changes.** We want to parse every revision layer of a redline, not just the final text, so the product can show which party introduced which change.
- **Layout recovery from PDFs.** Scanned documents arrive with two columns, footers that interrupt sentences and page numbers in the middle of clauses. Our layout stage is good and could be better.
- **A test corpus that keeps us honest.** We maintain about 9,000 annotated contracts as a regression suite. You will add to it, curate it, and occasionally argue with our legal engineers about what the right answer is.

## The Team

You will join the Document Intelligence team: four engineers, two of whom work mostly on the parser, plus a legal engineer embedded with us who used to negotiate these agreements for a living. You would report to Anneliese, our engineering lead for the team. The ML team, which builds the clause classifiers that sit on top of the tree, is the parser's most demanding customer, and you will work with them weekly.

## What We Are Looking For

- Six or more years of professional software engineering, including meaningful work in a statically typed functional language
- Experience with parsers, compilers, document processing or similarly grammar-shaped problems
- Care for correctness that extends to writing the property-based test before the fix
- Comfort with ambiguity of the linguistic kind; contracts are written by humans, under deadline, for adversaries
- The ability to explain a technical trade-off to a lawyer without either party leaving the room annoyed

## Helpful, Not Required

- Familiarity with PDF internals or OCR pipelines
- Exposure to legal documents, whether professionally or through a regrettable personal lease
- Experience operating a latency-sensitive service in production

## Practicalities

This role is hybrid from our Flatiron office, Tuesday to Thursday. The salary range above is our good-faith range for New York; the role also carries an annual bonus and equity. Our process is a conversation with Anneliese, a technical interview on a small parsing problem (in a language of your choice), a design discussion about cross-reference resolution, and a meeting with our CTO. We aim to make a decision within three weeks of your first call.`,
    },
    {
      key: "legal-engineer",
      title: "Legal Engineer",
      department: "Product",
      team: "Legal Engineering",
      location: "New York, NY",
      address: { locality: "New York", region: "New York", country: "United States" },
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## What a Legal Engineer Does Here

A customer's playbook usually arrives as a 40-page memo, a spreadsheet of fallback positions, and the institutional memory of one senior lawyer who is about to go on leave. A legal engineer turns that into something Lumenfold can apply: a structured set of positions, each with the clause language it accepts, the language it rejects, the redline it proposes, and the circumstances in which it should escalate rather than decide.

It is part translation, part product design and part quality control. You will be the person in the room who can read a limitation-of-liability clause and a JSON schema with equal comfort, and who notices when the two disagree.

## Responsibilities

- Lead playbook onboarding for new enterprise customers, working directly with their legal teams over four to eight weeks
- Write and maintain our library of standard positions for NDAs, MSAs, data processing agreements and order forms, which most customers start from
- Review the product's output on real agreements and turn its mistakes into precise bug reports and evaluation cases for the ML and parser teams
- Help product managers decide what the playbook editor should and should not allow a lawyer to express
- Contribute to our annotated contract corpus, and adjudicate disagreements among annotators

## About You

- A JD and at least three years of commercial contracting experience, in-house or at a firm; you have negotiated NDAs and services agreements in volume
- Real curiosity about software. Perhaps you have written scripts, built automations, or simply been the person your team asked when the document-assembly tool broke
- Precision in writing. A misplaced "not" in a playbook position is, for us, a production incident
- Patience with ambiguity, and the confidence to make a call and document why

You do not need to be admitted in New York, or to be practising. You will not be giving legal advice to anyone, which several of our legal engineers describe as the best part of the job.

## Where and How

Hybrid from Flatiron, Tuesday to Thursday, with occasional customer visits. You will join a team of five legal engineers, led by Corinne, who spent nine years as deputy general counsel at a logistics company. The role includes an annual bonus. Interviews: a conversation with Corinne, a practical exercise in which you turn a short (fictional) playbook memo into structured positions, a session with a product manager, and a final chat with one of our founders.`,
    },
    {
      key: "ml-engineer-nlp",
      title: "Machine Learning Engineer, Contract Understanding",
      department: "Engineering",
      team: "Machine Learning",
      location: "New York, NY",
      address: { locality: "New York", region: "New York", country: "United States" },
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "NYC", currency: "USD", min: 175000, max: 210000 }], bonus: true, equity: true },
      body: `## The Problem

Contracts are a peculiar kind of text. They are long, highly structured, full of defined terms, and adversarial by design: every sentence was drafted by someone hoping the other side would read it less carefully than they did. A clause that looks like a standard confidentiality carve-out may, three words from the end, exclude the very information the customer cares about most.

Lumenfold's models answer questions such as: which playbook position does this clause correspond to; does it fall within the acceptable range; if not, what is the narrowest redline that would bring it within range; and how confident are we? Lawyers act on these answers, so "usually right" is not the bar. The bar is "right, or clearly flagged as uncertain".

## What You Will Work On

- **Clause classification and position matching.** Our current system combines fine-tuned encoder models with retrieval over each customer's playbook. It performs well on NDAs and less well on long-tail MSA provisions. You will improve it.
- **Redline generation.** We generate proposed edits with large language models, constrained so that they change as little text as possible and never alter a defined term inadvertently. Making that reliable is an engineering problem as much as a modelling one.
- **Calibration.** When the model says it is 90% sure, it should be right nine times in ten. Lawyers forgive a model that says "I am not sure"; they do not forgive one that is confidently wrong. We need better calibration across customers whose playbooks differ widely.
- **Evaluation.** We keep a held-out set of about 4,000 clauses annotated by our legal engineers, plus per-customer evaluation sets. You will extend these, add adversarial cases, and make sure no model ships without beating the incumbent on them.
- **Cost and latency.** A 60-page agreement should be reviewed in under a minute and for a few cents. Today it takes about two minutes. Part of the job is making it cheaper without making it worse.

## The Team

The Machine Learning team is five engineers and one research scientist, led by Tomasz. You will also work closely with the Document Intelligence team, whose parser produces the structured document tree your models consume, and with our legal engineers, who are the closest thing we have to ground truth.

## What We Are Looking For

- Four or more years building and shipping machine learning systems in production, with a substantial focus on natural language
- Strong Python, and comfort with PyTorch and the usual tooling for training and serving models
- Practical experience with large language models: prompting, fine-tuning, constrained decoding, evaluation, and an informed scepticism about each
- Rigour about evaluation. You have built an evaluation set and defended it against a product manager who wanted to ship anyway
- Good judgement about when a rule, a small model or a large model is the right tool

## Bonus Points

- Experience with legal, financial or regulatory documents
- Work on calibration, selective prediction or human-in-the-loop systems
- Familiarity with retrieval systems and hybrid search
- Experience distilling a large model into a smaller one that is cheap enough to run on every clause of every agreement

## Logistics

Hybrid, from our Flatiron office Tuesday to Thursday. The role carries an annual bonus and equity in addition to the base salary range shown. The process consists of an introductory call with Tomasz, a technical interview on ML fundamentals and system design, a take-home analysis of a small (synthetic) clause dataset that we pay $400 for, and conversations with a legal engineer and our CTO.`,
    },
    {
      key: "senior-counsel",
      title: "Senior Commercial Counsel",
      department: "Legal",
      team: "Legal",
      location: "New York, NY",
      address: { locality: "New York", region: "New York", country: "United States" },
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "NYC", currency: "USD", min: 210000, max: 240000 }], bonus: true },
      body: `## The Position

We are, we recognise, a contract-review company asking a lawyer to review our contracts. The irony has not escaped us, and it will not escape you, because you will use Lumenfold every day on our own agreements, and you will tell us candidly where it falls short.

As Senior Commercial Counsel you will be the second lawyer on our legal team, reporting to our General Counsel, Priya. You will own the commercial side of the house: customer agreements, vendor contracts and partnerships, with a meaningful role in privacy and product counselling.

## Your Docket

- Negotiate enterprise customer agreements, often with legal departments that are, themselves, sophisticated users of contract-review software (they will notice if our paper is sloppy)
- Maintain our template MSA, order form, DPA and security addendum, and the playbook that governs how far our sales team can bend them
- Review vendor and procurement contracts, including our AI model providers' terms, which change more often than one would like
- Advise product and engineering on data use, customer confidentiality and the terms under which we may train or evaluate models on customer documents (in short: only with explicit permission, and we would like to keep it that way)
- Support our London entity on UK and EU commercial and data protection matters, with outside counsel as needed
- Act as a design partner to our product team, which values feedback from practising lawyers more than almost anything

## Qualifications

- A JD and admission to the New York bar (or eligibility for in-house registration)
- Seven or more years of commercial transactions experience, including time at a law firm and at least three years in-house at a software company
- Deep familiarity with SaaS agreements, data processing terms and limitation-of-liability negotiation
- Working knowledge of US state privacy laws and GDPR
- Judgement about which hills are worth defending, and the commercial sense to know that most are not

## Worth Knowing

Our deal volume is high and our sales cycle is short, so you will be busy; we have, however, a rather good tool for the routine parts. The role is hybrid from Flatiron, Tuesday to Thursday, and carries an annual bonus alongside the base range above. Interviews are with Priya, our Chief Revenue Officer, one of our legal engineers, and our CEO, plus a short written exercise: a markup of one of our own (lightly anonymised) customer redlines.`,
    },
    {
      key: "it-security-lead",
      title: "IT & Security Lead",
      department: "Engineering",
      team: "Security",
      location: "New York, NY",
      address: { locality: "New York", region: "New York", country: "United States" },
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "NYC", currency: "USD", min: 150000, max: 175000 }] },
      body: `## Why This Role Exists

Our customers send us their unsigned contracts: acquisitions not yet announced, pricing they would rather competitors not see, the terms of a settlement. Their legal departments, quite properly, want evidence that we deserve that trust. In practice the evidence takes three forms: our SOC 2 Type II report, the security questionnaires that accompany nearly every enterprise deal, and the discipline with which we run our own systems day to day.

We have held a SOC 2 Type II report for three years. Each annual audit has been clean, and we intend to keep it that way, ideally with rather less late-night evidence gathering than last year. You would become the owner of that program, and of IT and corporate security more broadly.

## What You Will Own

- **The SOC 2 program.** Controls, evidence, auditor relations, and the annual audit window, which you will make uneventful. Exceptions in the report are read closely by our customers' lawyers, who are paid to read closely.
- **Corporate IT.** Laptops for 110 people across New York and London, identity and single sign-on, device management, onboarding and offboarding that are complete on the day rather than eventually.
- **Security questionnaires and customer reviews.** With our sales engineers, you will answer the hard questions and maintain our trust documentation, so that most questionnaires are answered from a library rather than from scratch.
- **Vendor risk.** Assessing the tools we adopt, with particular attention to anything that touches customer documents, including our AI model providers.
- **Security awareness and incident response.** Phishing exercises, an incident-response plan that has actually been rehearsed, and a calm presence when something does happen.

You will work closely with our platform engineering team, which owns production infrastructure security, and with our General Counsel on privacy and contractual commitments. You will report to our CTO, and you would have budget to hire an IT specialist in your first year.

## Requirements

- Five or more years in IT, security or compliance, including direct ownership of a SOC 2 audit (Type II preferred) from planning to final report
- Hands-on administration of identity providers, device management and productivity suites for a company of at least 50 people
- Comfort reading and answering customer security questionnaires without overpromising
- Enough engineering literacy to have a productive conversation with platform engineers about logging, access reviews and encryption
- Clear, careful writing; many of your sentences will end up quoted in contracts

## Nice to Have

- ISO 27001 experience, as several European customers have begun asking about it
- Familiarity with GDPR and data processing agreements from the operational side
- A security certification such as CISSP or CISM, although we weigh experience more heavily

## Details

Hybrid from Flatiron, Tuesday to Thursday, with roughly two trips a year to London. Interviews: a call with our CTO, a conversation with our General Counsel, a practical exercise reviewing a sample control set and a mock auditor request, and a meeting with the platform team.`,
    },
    {
      key: "enterprise-ae-london",
      title: "Enterprise Account Executive, EMEA",
      department: "Go To Market",
      team: "Sales EMEA",
      location: "London, United Kingdom",
      address: { locality: "London", region: "England", country: "United Kingdom" },
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "UK", currency: "GBP", min: 150000, max: 190000, ote: true }], commission: true },
      body: `## The Opportunity

Our London office opened eighteen months ago with one salesperson, one customer success manager and a borrowed meeting room. It now serves 45 customers across the UK, the Nordics, the Benelux and Germany, and has outgrown the meeting room. We are hiring a second enterprise account executive to take on the larger end of the European market: legal departments of twenty lawyers or more, often inside companies with revenue measured in billions.

## What You Will Do

- Own a territory of named enterprise accounts across EMEA, with a focus on the UK and DACH
- Run full-cycle deals, typically four to seven months, from first conversation with a general counsel to signature
- Navigate buying committees that include legal, legal operations, procurement, information security and, increasingly, a works council
- Work with our solutions team to run pilots on customers' own (redacted) agreements, which is where most deals are won
- Build relationships with the legal operations community in London, which is small, well connected and allergic to hard selling
- Feed what you hear back to product; European customers have specific needs around GDPR, multilingual contracts and data residency

## About You

- Six or more years of enterprise software sales, with a consistent record against quotas of £800,000 or more
- Experience selling to legal, compliance, finance or other risk-averse professional buyers
- The patience for long cycles and the discipline to keep them moving
- Fluent English; German, Dutch or a Nordic language would be useful but is not required
- A former lawyer who moved into sales would interest us very much indeed

## Compensation and Arrangements

On-target earnings of £150,000 to £190,000, split evenly between base and commission, uncapped, with accelerators above quota. The London team works from our office near Old Street three days a week, Tuesday to Thursday, and you can expect to travel within Europe two or three times a month during busy quarters, and to New York twice a year.

The process: a conversation with our VP of Sales for EMEA, a meeting with our London customer success manager, a role-played discovery call with a (friendly) general counsel, and a short deal-plan presentation to our Chief Revenue Officer.`,
    },
    {
      key: "customer-success",
      title: "Customer Success Manager (former lawyers welcome)",
      department: "Customer",
      team: "Customer Success",
      location: "New York, NY",
      address: { locality: "New York", region: "New York", country: "United States" },
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## An Unusual Customer Success Role

Our customers are lawyers. They are exacting, short of time, and professionally trained to find the flaw in whatever they are shown. A customer success manager who has never sat on their side of the table can do the job; one who has sat there, and has felt the fifteenth NDA of the week land at 6:40 pm, tends to do it rather better. Hence the parenthetical in the title.

To be clear, legal training is welcome, not required. What is required is credibility with legal teams and genuine interest in how they work.

## In This Role You Will

- Look after a book of roughly 35 mid-market and enterprise customers, each with a legal team of between three and forty people
- Run onboarding after the playbook is configured: training lawyers, setting up workflows, and making sure the tool is part of how contracts arrive, not a separate step that gets forgotten
- Hold quarterly reviews in which you show the customer, with data, how many agreements went through Lumenfold, how long review took, and where their playbook could be tightened
- Spot accounts at risk early (usage dropping, a champion leaving, a new general counsel with different views) and act before renewal season
- Work with account executives on renewals and expansions, without becoming a salesperson yourself
- Bring precise, well-evidenced feedback to product and legal engineering

## You Might Be a Good Fit If

- You have three or more years in customer success, account management or client service, or you have practised law for a few years and want a change of pace
- You can explain a product to a sceptical expert without overselling it
- You are organised enough to keep 35 relationships in good order at once
- You write well; much of your influence will come through clear, short emails and notes

## Practical Details

Hybrid from Flatiron, Tuesday to Thursday, with occasional customer visits in the Northeast. The role includes an annual bonus tied to retention and customer health. You will report to Marcus, our Head of Customer Success, who practised employment law for six years before concluding he preferred solving problems that did not end in depositions. Interviews: a call with Marcus, a mock quarterly review using a sample account, a conversation with a legal engineer and one with an account executive.`,
    },
    {
      key: "product-marketing",
      title: "Senior Product Marketing Manager",
      department: "Marketing",
      team: "Product Marketing",
      location: "New York, NY",
      address: { locality: "New York", region: "New York", country: "United States" },
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## The Brief

Legal technology has, over the past few years, become a crowded and somewhat breathless category. Every vendor claims to use AI; most claim to "transform" legal work. General counsel have learned to discount all of it. Our task is to explain what Lumenfold actually does, for whom, and how well, in terms a careful buyer will believe.

You would be our first dedicated product marketer, reporting to our VP of Marketing, Helena, and working closely with product, sales and our legal engineers.

## What You Will Do

- Own positioning and messaging for our core review product and the two new modules launching next year (obligation tracking and a negotiation history view)
- Plan and run launches: the story, the materials, the sales enablement, and the measurement afterwards
- Build the sales team's toolkit: battlecards that are honest about where competitors are stronger, demo narratives, objection handling, and pricing guidance
- Turn customer results into case studies with real numbers, which, given that our customers are lawyers, requires a great deal of patience with approvals
- Run win-loss interviews every quarter and report what you learn plainly, including when we lost for reasons we would rather not hear
- Keep a clear view of the market: who is buying, what they compare us with, and how budgets in legal departments are shifting

## What We Are Looking For

- Six or more years in product marketing at B2B software companies, including at least one product launch you can walk us through from first draft to results
- Experience marketing to expert, risk-averse buyers: lawyers, finance leaders, clinicians, security teams or similar
- A gift for plain language. You can describe a technical capability in one accurate sentence and resist adding the second, less accurate one
- Comfort with data, from pipeline attribution to product usage
- Credibility with salespeople, earned through materials they actually use

## Also Good to Know

Legal background is not required, though an interest in how legal departments operate is. The role is hybrid from Flatiron, Tuesday to Thursday. Interviews: a conversation with Helena, a session with our Head of Product, a written exercise in which you draft positioning for a hypothetical new module, and a meeting with two account executives.`,
    },
    {
      key: "legal-ops-analyst",
      title: "Legal Operations Analyst",
      department: "G&A",
      team: "Legal",
      location: "New York, NY",
      address: { locality: "New York", region: "New York", country: "United States" },
      isRemote: null,
      workplaceType: null,
      body: `## The Role, Briefly

Our own legal team (two lawyers and a great many contracts) needs an analyst to keep its machinery running. You will manage the intake queue for contract requests, keep our contract repository complete and correctly tagged, track renewal and notice dates so that nothing auto-renews by accident, and produce a short monthly report on volumes and turnaround times.

You will also be our in-house test user: you will run our agreements through Lumenfold before the lawyers see them and log every misstep for the product team.

## You Will Need

- One to three years in legal operations, contract administration or paralegal work
- Meticulous organisation, and comfort with spreadsheets and data
- A calm way with salespeople who need a signature by five o'clock

Based at our Flatiron office in New York, reporting to our General Counsel.`,
    },
    {
      key: "chief-of-staff",
      title: "Chief of Staff to the CEO",
      department: "Office of the CEO",
      team: "Executive",
      location: "New York, NY",
      address: { locality: "New York", region: "New York", country: "United States" },
      isRemote: true,
      workplaceType: "Hybrid",
      isListed: false,
      body: `## A Note Before You Read Further

This posting is unlisted. If you are reading it, someone at Lumenfold probably sent it to you, because they thought of you. That is a compliment; please treat the role details as confidential until we speak.

## The Role

Our CEO, Daniel, co-founded Lumenfold after a decade as an in-house lawyer. He is good at customers, product and the board, and less good at saying no to meetings. As the company has grown past 100 people, the number of things that need his attention has outpaced the hours in which he can give it.

The Chief of Staff will be his partner in running the company: deciding what reaches him, driving the work that falls between teams, and making sure that decisions, once made, are carried out.

## What You Will Do

- Run the operating cadence: weekly leadership meetings, quarterly planning, and the board-meeting cycle, including drafting the board deck
- Own two or three cross-functional projects at any given time; the first will likely be our expansion of the London office and the hiring plan behind it
- Prepare Daniel for important meetings with customers, investors and candidates, and follow up on what was agreed
- Act as a trusted point of contact for the leadership team, and tell Daniel what he needs to hear, particularly when it is not what he wants to hear
- Write. Memos, plans, updates to the company and to investors. Much of the job happens in documents

## Who We Are Looking For

- Five to eight years of experience in management consulting, strategy, operations, or as a lawyer at a firm or in-house, followed by work inside a growing company
- Excellent judgement about priorities and people, and complete discretion
- Exceptional writing and the ability to synthesise a messy situation into a one-page recommendation
- Comfort with numbers: you can build a plan in a spreadsheet and interrogate someone else's
- A legal background would be helpful, given our customers and our CEO, but is far from required

## Arrangements

The role is hybrid from our Flatiron office, Tuesday to Thursday, though in practice it follows Daniel's calendar, which includes about one trip to London each quarter. We will discuss compensation openly in the first conversation. We expect the role to last two to three years, after which we would hope to help you into a leadership role at Lumenfold or elsewhere.

The process is deliberately short: a conversation with our Head of People, two conversations with Daniel, a working session on a real planning problem, and meetings with two members of the leadership team.`,
    },
    {
      key: "senior-product-designer",
      title: "Senior Product Designer",
      department: "Product",
      team: "Design",
      location: "New York, NY",
      address: { locality: "New York", region: "New York", country: "United States" },
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "NYC", currency: "USD", min: 160000, max: 185000 }] },
      body: `## The Design Problem

A lawyer reviewing a contract in Lumenfold is doing three things at once: reading the document, reading our analysis of it, and deciding whether to trust that analysis. Each of the 140 issues we might flag in a services agreement must be easy to find, quick to evaluate and simple to accept, edit or reject, without the lawyer losing their place in a 60-page document. Get this wrong and the product is slower than reading the contract yourself, which, for our customers, is a familiar and much-loved alternative.

## What You Will Work On

- **The review workspace.** The side-by-side view of contract and analysis is our most used screen, and it was designed when the product flagged eight issues rather than eighty. It needs rethinking.
- **Explaining the machine.** When Lumenfold proposes a redline, the lawyer should see why: which playbook position applied, which language triggered it, and how confident we are. We want this to inform, not clutter.
- **The playbook editor.** Legal teams configure their positions in a tool that is powerful and, candidly, intimidating. Many customers rely on our legal engineers to use it for them; we would like them not to need to.
- **Integration with the places lawyers already work.** Their word processor and their email are not going anywhere; our product must meet them there.

## About You

- Six or more years of product design, with a portfolio showing complex, information-dense software for professional users
- Experience designing for expert users whose trust is earned slowly and lost quickly
- Strong interaction design and prototyping skills; text-heavy interfaces are your preferred terrain
- A habit of research: you will sit with lawyers as they work, and you know how to watch without leading
- The ability to work closely with engineers on what is feasible, and to hold firm on what matters

## Team and Practicalities

You will be one of three product designers, reporting to our Head of Product, Rafael, and paired with the review-workspace product team. Our customers are generous with research time, and we have a panel of around 40 lawyers who have agreed to be interviewed regularly. The role is hybrid from Flatiron, Tuesday to Thursday.

Interviews: a portfolio presentation, a collaborative design session on a real (simplified) problem from the review workspace, a conversation with an engineer and a legal engineer, and a final meeting with Rafael.`,
    },
  ],
};
