// Quarrylane: invented. Invoice chasing, bank-feed reconciliation and early payment for small
// businesses. London (Shoreditch), engineers remote across the UK and EU.
import type { CompanySpec } from "../types";

const LONDON = { locality: "London", region: "England", country: "United Kingdom" };

export const quarrylane: CompanySpec = {
  slug: "quarrylane",
  urlSegment: "quarrylane",
  style: { headings: "h2", boldInHeadings: true, lists: "li-p", paragraphAttr: true, spacer: true },
  layout: ["about", "role", "benefits"],
  about: `## Quarrylane, briefly

Small businesses rarely go under because nobody wants what they sell. They go under waiting to be paid. The plumbers, electricians, design agencies and food wholesalers who use us were, on average, paid 23 days late before they signed up. Now it's nine.

Quarrylane chases unpaid invoices on their behalf: politely at first, then persistently, always in their own tone of voice. It reconciles their bank feeds, so they know who has paid without opening a spreadsheet. And when one of their customers has approved an invoice, we'll pay it early for a small flat fee that we print in large type.

We're about 120 people, backed by a Series B, with a headquarters above a former piano warehouse in Shoreditch. Most engineering roles are remote within the UK and EU. Most other roles are hybrid, with two fixed days a week in the office. Each ad says which. Around 41,000 businesses use us, and most of them have never said "accounts receivable" out loud. We'd like to keep it that way.`,
  benefits: `## What you get

- 27 days' holiday plus public holidays, and the week between Christmas and New Year off for everyone
- Private medical and dental cover from your first day
- 5% employer pension contribution, or the local equivalent if you're employed outside the UK
- £1,000 a year (or €1,200) to spend on learning, with no form to fill in beyond a receipt
- 16 weeks' fully paid parental leave for any new parent, however you became one
- A laptop of your choice and £500 towards your home desk and chair
- We pay our own suppliers within seven days. It seemed only fair.

Quarrylane is an equal opportunity employer. If you need an adjustment at any stage of the process, tell us and we'll make it without fuss.`,
  jobs: [
    {
      key: "senior-backend-ledger",
      title: "Senior Backend Engineer, Ledger",
      department: "Engineering",
      team: "Ledger",
      location: "Remote - European Union",
      address: { country: "European Union" },
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "EU", currency: "EUR", min: 105000, max: 130000 }], equity: true },
      body: `## The job

Every pound that moves through Quarrylane passes through the ledger. An invoice is raised, part-paid, disputed, credited, paid early by us, then repaid by the customer three weeks later. Each of those steps is a set of entries that must balance to the penny, forever. When they don't, a plumber in Swindon sees the wrong balance, and he rings us. He is right to.

The ledger is a double-entry system we built ourselves in Python and Django on PostgreSQL. It records around 1.8 million postings a day and it has not lost one yet. It has, however, grown up fast. Some of its rules live in the database, some in a Django model's save method, and one important one lives in a comment that says "do not change this". We'd like you to help us fix that, carefully.

You'll be one of five engineers on the Ledger team, reporting to Priya, our Engineering Manager for Money. You can live anywhere in the European Union. The team meets in person twice a year, usually in Lisbon, sometimes in London, travel paid.

## What you'll do

- Own the correctness of the ledger: invariants, reconciliation jobs, and the alarms that wake someone up when a single account is off by a cent
- Move our posting rules out of scattered model methods into one explicit, tested layer, without a big-bang rewrite and without downtime
- Design the accounting for new products before they launch. Next up is partial early payment, where we advance 60% of an invoice and the rest settles later
- Make month-end boring. Today our finance team still exports two reports and compares them by hand. That should be a query
- Review code that touches money with the attention it deserves, and teach the rest of engineering how to write it
- Take your turn on call, roughly one week in six. Pages are rare; we'd like them rarer

## You'll need

- Six or more years of backend engineering, mostly in Python, with real production experience of Django
- To have built or run something where being wrong cost money: a billing system, a payments flow, a ledger, a wallet, an exchange. Tell us what went wrong and what you changed
- A working understanding of double-entry bookkeeping. You don't need to be an accountant, but you should know why a debit on one account is a credit on another, and why we never update a posting
- Strong PostgreSQL: transactions, isolation levels, locking, and how to read a query plan without guessing
- Habits that make correctness cheap: idempotency keys, property-based tests, migrations that can be rolled back
- Clear written English. We're remote, so most decisions happen in documents

## Useful, not essential

- Experience with open banking payment initiation or with direct debit schemes
- Exposure to event sourcing, or to the trade-offs of not doing it
- Familiarity with UK or EU payment regulation, enough to know when to ask our compliance team

## Your first six months

In the first month you'll ship something small to production and do a week of on-call shadowing, so you meet the ledger at its least flattering. By month three you'll own one of the reconciliation jobs outright and have written the design document for the new posting layer, which the whole team will pick apart in a friendly way. By month six we'd like the first product, probably credit notes, to be posting through that layer in production, with the old code path deleted rather than merely abandoned.

## Our stack

Python 3.12, Django, PostgreSQL 16, Celery with Redis, and a small amount of Go in the services that talk to banks. We deploy on Kubernetes at a major cloud provider, several times a day, behind feature flags. Tests run in about six minutes. We'd like four.

## The numbers

€105,000 to €130,000 a year, depending on experience, plus share options. We're employed through our own EU entity in most countries and an employer of record elsewhere; the salary is the same wherever in the EU you live.

## How we hire

A 30-minute call with Priya. A two-hour technical conversation with two of the team, where we work through a real ledger bug we once shipped (it's been fixed; you'll like it). A shorter chat about how you work with others. Then an offer, usually inside three weeks. No take-home.`,
    },
    {
      key: "backend-bank-feeds",
      title: "Backend Engineer, Bank Feeds",
      department: "Engineering",
      team: "Bank Feeds",
      location: "London",
      address: LONDON,
      secondaryLocations: [
        { location: "Dublin", locality: "Dublin", country: "Ireland" },
        { location: "Amsterdam", locality: "Amsterdam", region: "North Holland", country: "Netherlands" },
        { location: "Lisbon", locality: "Lisbon", country: "Portugal" },
        { location: "Berlin", locality: "Berlin", country: "Germany" },
      ],
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: {
        tiers: [
          { title: "UK", currency: "GBP", min: 70000, max: 88000 },
          { title: "EU", currency: "EUR", min: 75000, max: 95000 },
        ],
        equity: true,
      },
      body: `## The job

Reconciliation sounds dull until you've watched a business owner do it by hand on a Sunday night. We pull transactions from 34 banks through open banking APIs, match each one to the invoice it pays, and mark it settled before the customer has finished their coffee. When it works, nobody notices. When a bank changes its date format on a Friday afternoon, the Bank Feeds team notices first.

This role is hybrid. You can be based in London and come into Shoreditch twice a week, or join one of our small groups in Dublin, Amsterdam, Lisbon or Berlin, who share a coworking space on the same two days.

## What you'll do

- Build and maintain connectors to banks' open banking APIs, including the ones that rate-limit you for asking politely
- Improve the matcher. It gets 91% of payments right without help. The other 9% are references like "INV 2041 + 2043 less credit", and they are where the work is
- Make consent renewals painless, so customers don't silently lose their feed every 90 days
- Write the alerts that tell us a bank is misbehaving before our customers do
- Pair with the Ledger team whenever a matched payment becomes a posting
- Keep a shared notebook of each bank's quirks, so the next engineer to meet one doesn't have to rediscover it at 6pm

A typical week: one connector fix, one improvement to the matcher measured against last month's unmatched pile, a code review or three, and a short call with support about the customer whose payments all arrive with the reference "thanks mate".

## You'll need

- Three or more years building backend systems in Python, with Django in production
- Experience integrating with flaky third-party APIs, and opinions about retries, backoff and idempotency
- Comfort with PostgreSQL and with messy data that arrives late, twice, or in the wrong currency
- A sense of humour about banks

## Useful, not essential

- Prior work with open banking, PSD2 or account information services
- Experience with fuzzy matching or simple scoring models

## The numbers

£70,000 to £88,000 in the UK, or €75,000 to €95,000 if you're in Ireland, the Netherlands, Portugal or Germany. Share options on top.

## How we hire

A call with Tomás, who leads the team, a paired session on a real (anonymised) batch of unmatched payments, and a conversation with two engineers from neighbouring teams.`,
    },
    {
      key: "security-engineer",
      title: "Security Engineer",
      department: "Engineering",
      team: "Security",
      location: "London",
      address: LONDON,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "UK", currency: "GBP", min: 85000, max: 100000 }], equity: true },
      body: `## The job

We hold bank credentials, customer lists and the payment details of 41,000 small businesses. We also lend them money. That combination attracts attention, and not all of it is friendly.

You'll be our second security engineer, joining Hannah, who has been doing this alone for eighteen months and would like a colleague before she forgets what weekends are. You'll be in the Shoreditch office on Tuesdays and Thursdays.

The immediate project is our first SOC 2 Type II audit. Our observation window opens in March. Most controls exist; some exist mainly in Hannah's head. Your job is to help turn them into evidence an auditor will accept, without turning engineering into a box-ticking department.

## What you'll do

- Prepare us for the SOC 2 Type II audit: map controls, automate evidence collection, close the gaps we already know about, and find the ones we don't
- Own access management. Today joiners get access within an hour. Leavers lose it within a day. We'd like both to be minutes
- Run our vulnerability management: dependency scanning, container images, cloud configuration, and the boring follow-through that actually gets things patched
- Threat-model new features with the teams building them, early enough to change the design
- Lead incident response when something goes wrong, and write the post-mortem afterwards
- Answer the security questionnaires our larger partners send us, then work out how to stop answering the same 300 questions by hand

## You'll need

- Four or more years in a security role at a software company, ideally one that handles money or sensitive data
- Hands-on experience preparing for, or living through, a SOC 2 or ISO 27001 audit
- Enough engineering to write the automation yourself, in Python or Go, and to review a pull request credibly
- Solid knowledge of cloud security on a major provider, identity and access management, and Kubernetes hardening
- The ability to say no in a way that leaves people wanting to come back to you

## Useful, not essential

- Experience in an FCA-regulated firm
- Detection engineering, or running a bug bounty programme

## The numbers

£85,000 to £100,000 a year, plus share options.`,
    },
    {
      key: "lead-data-scientist-risk",
      title: "Lead Data Scientist, Risk",
      department: "Data",
      team: "Risk",
      location: "London",
      address: LONDON,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "UK", currency: "GBP", min: 85000, max: 105000 }], equity: true },
      body: `## The job

When we pay an invoice early, we are betting that the business on the other end will eventually pay it. Usually they do. Sometimes they pay a fortnight late. Occasionally they dissolve the company and move to Marbella. The difference between those three outcomes is most of our margin.

The Risk team predicts which invoices will be paid late, how late, and which won't be paid at all. Those predictions decide whether we offer early payment, what we charge, and how hard our reminders push. They also decide whether a joinery firm in Leeds gets its money this week or next month, so we'd like them to be right, and explainable.

You'll lead a team of three data scientists and one analytics engineer, report to Olu, our Head of Data, and work closely with credit, finance and the Reminders product team. You'll be in Shoreditch on Tuesdays and Wednesdays.

## The problem, in a little more detail

We see both sides of a lot of invoices. When a wholesaler invoices a café through Quarrylane, we know the wholesaler's history, the café's payment record with every other supplier using us, the invoice amount relative to their usual orders, whether the café has opened the reminder emails, and, if they've connected their bank feed, roughly how much cash they have. That's a rich signal. It's also a biased one: we only observe outcomes for invoices we chose to fund, and our customers skew towards trades and hospitality, both of which are seasonal.

Our current model is a gradient-boosted classifier that predicts "paid more than 30 days late". It was built two years ago and it has served us well, but it answers a cruder question than the business now asks. We'd like to predict the full distribution of payment timing, at invoice level, updated daily as new information arrives.

## What you'll do

- Replace our late-payment classifier with a time-to-payment model that gives credit and pricing a calibrated distribution, not a single score
- Deal honestly with selection bias from funded-only outcomes, and design small, controlled experiments where the data can't tell us the answer
- Build monitoring that catches drift early. Last December our model was confidently wrong for a week, because half our customers were closed for the holidays
- Work with the Reminders team on which nudges actually change payment behaviour, and which just annoy people
- Set the technical direction for the team: how we validate models, what goes into production, and what "explainable" means when a credit analyst asks why we declined something
- Hire. We plan to add two people next year
- Present to the credit committee each quarter, in plain English, with the uncertainty left in

## You'll need

- Seven or more years building predictive models that made real decisions, including at least two leading other data scientists
- Experience with credit risk, fraud, insurance or another field where the cost of being wrong is lopsided and measured in money
- Strong Python and SQL, and fluency with survival analysis or other time-to-event methods
- A practical grasp of calibration, and of why a well-calibrated mediocre model can beat a sharp overconfident one
- Experience putting models into production with engineers, and keeping them healthy afterwards
- The judgement to say "we don't know yet" in a meeting full of people who want a number

## Useful, not essential

- Familiarity with UK consumer or commercial credit regulation
- Experience with causal inference for uplift or treatment effects
- Knowledge of small-business finance from the inside. Several of us grew up in family businesses, and it shows

## How we work

We use Python, scikit-learn and LightGBM, with dbt and PostgreSQL for features and a small model-serving service maintained by the platform team. Models ship behind shadow mode first: two weeks of predictions logged alongside the old model before anyone acts on them.

## The numbers

£85,000 to £105,000 a year, plus share options.

## How we hire

An hour with Olu. A case discussion, based on a real (anonymised) portfolio, with two members of the Risk team and our Head of Credit. A conversation about leading people. We don't set take-homes for lead roles; we'd rather talk.`,
    },
    {
      key: "product-manager-reminders",
      title: "Product Manager, Reminders",
      department: "Product",
      team: "Reminders",
      location: "London",
      address: LONDON,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "UK", currency: "GBP", min: 75000, max: 90000 }], equity: true },
      body: `## The job

Reminders is the oldest part of Quarrylane, and still the reason most customers sign up. It sends about 400,000 emails, texts and letters a month on behalf of small businesses who would rather not send them themselves. A good reminder gets an invoice paid. A bad one loses a customer their customer.

We need a product manager to own it. You'll work with a team of four engineers, a designer and a data scientist on loan from Risk, and you'll report to Fern, our Head of Product.

## What you'll be working on

- Tone. Customers can choose "friendly", "firm" or "final notice", which is about two settings too few. We want reminders that sound like the business sending them, without asking an electrician to write copy
- Timing. We know a lot about when invoices get paid. Reminders don't yet use most of it
- Phone calls. Some customers want us to ring their late payers. Others would leave if we did. Working out whether to build this, and how, is likely to be your first big decision
- The awkward cases: disputed invoices, part-payments, customers who are also suppliers. Nobody wants a "final notice" sent to someone halfway through a complaint
- Measuring what matters. "Emails sent" is not a goal; "days to payment" and "customers still speaking to each other" are

## You'll need

- Four or more years as a product manager on a product with real usage, where you can point at numbers that moved because of you
- Comfort with experiments, and the honesty to report the ones that didn't work
- The ability to write a clear one-page brief, then defend it against a room of engineers without getting defensive
- Interest in how small businesses actually run, gained ideally by talking to some

## Useful, not essential

- Experience with messaging products, notification systems or collections
- Familiarity with the rules around chasing debts in the UK. We stay a long way inside them

## The numbers

£75,000 to £90,000, plus share options. Our office days are Tuesday and Thursday.

## How we hire

A call with Fern. A working session where we give you six months of real reminder data and an hour to tell us what you'd do. A conversation with the team. A final chat with our CEO, Ade.`,
    },
    {
      key: "product-designer",
      title: "Product Designer",
      department: "Product",
      team: "Design",
      location: "London",
      address: LONDON,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## The job

Our customers use Quarrylane in a van between jobs, on a phone with a cracked screen, wearing gloves. Or at a kitchen table at 11pm, with a glass of wine and a shoebox of receipts. Neither of them wants to learn what "reconciliation" means.

We're looking for a product designer to make money admin feel like it takes two minutes, because for our customers it should. You'll join a design team of three, work day to day with the Bank Feeds and Early Pay teams, and report to Mei, our Design Lead. Office days are Tuesday and Thursday, in Shoreditch.

## What you'll do

- Redesign the "who owes me what" screen, which is the first thing 80% of customers look at, and which currently needs a legend
- Make early payment feel as simple as it is: one tap, one fee, money in your account. Then make sure customers understand exactly what they agreed to
- Design for the phone first. Two thirds of our sessions are on mobile, and the mobile app currently looks like the web app squeezed through a letterbox
- Run research yourself. We visit customers often, and you'll come along: a builders' merchant in Croydon, a florist in Bath
- Look after our design system with the frontend engineers, and delete more components than you add

## You'll need

- Three or more years designing digital products that shipped and that people used daily
- A portfolio that shows your thinking, including the versions that didn't work
- Strong interaction and visual design, and you can prototype well enough to test an idea before it's built
- Plain writing. In a product about money, the words are half the design
- Comfort with numbers, tables and states that change. Invoices can be draft, sent, viewed, overdue, part-paid, disputed and paid, sometimes in a single week

## Useful, not essential

- Experience in fintech or another regulated product, where the legal wording is not negotiable but the layout is
- Some front-end skills

## The numbers

£60,000 to £75,000 a year, plus share options.

## How we hire

A call with Mei. A portfolio review with two designers and a product manager, where you walk us through one project in depth. A short design exercise in the office, done together with us rather than alone at home.`,
    },
    {
      key: "account-executive-smb",
      title: "Account Executive, SMB",
      department: "Sales",
      team: "SMB",
      location: "London",
      address: LONDON,
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "UK", currency: "GBP", min: 60000, max: 80000, ote: true }], commission: true, equity: true },
      body: `## The job

Most of our customers find us through their accountant or a friend in the trade, and sign up without speaking to anyone. The ones who do want to speak to someone are usually bigger, busier and more sceptical: a wholesaler with 600 trade accounts, an electrical contractor with 40 vans, a design agency whose biggest client pays at 90 days.

You'll be one of six account executives in our London sales team, closing those businesses. This is a full-time office role, five days a week in Shoreditch. The team works best when people overhear each other's calls, and we've stopped pretending otherwise.

## What you'll do

- Run the whole sale from first demo to signature, for businesses turning over between £1m and £20m
- Work inbound leads that our SDRs in Manchester have qualified, and source a share of your own pipeline
- Explain early payment honestly, including when it isn't a good fit. We would rather lose a deal than sell finance someone doesn't need
- Bring in our onboarding team before the contract is signed, so nothing gets lost in the handover
- Tell product what customers keep asking for. They do listen; it has been known to annoy them
- Keep your pipeline honest in our CRM. Forecasts are reviewed on Mondays, briefly, with biscuits

Deals typically take three to six weeks and involve the owner plus whoever does the books, who is often their spouse. Average first-year contract value is around £7,000.

## You'll need

- Two or more years closing deals as an account executive, ideally selling software or financial services to small and mid-sized businesses
- A track record against quota that you can talk about in detail, good quarters and bad
- The ability to read a set of accounts and ask a finance director sensible questions about their debtor days
- A calm phone manner with people who are busy, suspicious and occasionally on a roof

## The numbers

On-target earnings of £60,000 to £80,000, split 60/40 between base and commission, uncapped. Share options on top. New starters get a reduced quota for their first three months.

## How we hire

A call with Kemi, our Sales Lead. A mock discovery call with one of our team playing a wholesaler who has heard it all before. A meeting with our Head of Revenue. We decide quickly.`,
    },
    {
      key: "sdr",
      title: "Sales Development Representative",
      department: "Sales",
      team: "Outbound",
      location: "Manchester",
      address: { locality: "Manchester", region: "England", country: "United Kingdom" },
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "UK", currency: "GBP", min: 38000, max: 45000, ote: true }], commission: true },
      body: `## The job

Our Manchester team is eight people in a converted mill in Ancoats, and they start most of our sales conversations. You'll call and email small businesses that have shown interest in Quarrylane, find out whether late payment is really costing them, and book the good ones in with an account executive in London.

It's an office role, Monday to Friday. You don't need sales experience. You do need to be comfortable picking up a phone forty times a day and hearing "not now" thirty-five of them. Our best SDRs have come from hospitality, retail and call centres, and several are now account executives.

On-target earnings are £38,000 to £45,000, with commission paid on meetings that turn into qualified opportunities. Training lasts two weeks, and you'll be paired with someone who's done the job for a year.`,
    },
    {
      key: "partnerships-accountants",
      title: "Partnerships Manager, Accounting Firms",
      department: "Go To Market",
      team: "Partnerships",
      location: "London",
      address: LONDON,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## The job

An accountant with 300 small-business clients knows exactly which of them are owed money and are too polite to chase it. One recommendation from that accountant is worth more than any advert we could buy. About a third of our new customers already arrive this way, mostly through firms who found us on their own.

We'd like to stop leaving that to luck. You'll build and run our partner programme for accounting and bookkeeping firms across the UK, from sole practitioners to the regional firms with a dozen offices. It's a hybrid role, with Tuesdays and Thursdays in Shoreditch and a fair amount of travel to firms and regional events.

## What you'll do

- Recruit new partner firms, starting with the 40 that already send us customers without being asked
- Design what partners get from us: training, a dashboard showing their clients' debtor days, referral fees where they're allowed and wanted, and a direct line to a human
- Run the relationships yourself for our 25 largest partners, and build a lighter-touch model for the long tail
- Show up where accountants are: regional conferences, practice-management meetups, the odd webinar at lunchtime
- Work with product on what accountants need to see, and where they should never be asked to log in

## You'll need

- Four or more years in partnerships, channel sales or account management, with at least some of that time spent working with accountants, bookkeepers or financial advisers
- An understanding of how a small accounting practice makes money, and what it worries about at year end
- The patience to build relationships that take a year to pay off, and the discipline to report on them before then
- Comfort presenting to a room of 200 people or a single sceptical partner in a back office

## Useful, not essential

- An accounting qualification, or time spent working in practice
- Experience with integrations between accounting software and other tools

## How we hire

A call with our Head of Revenue, a conversation with two of our existing partner firms (they've agreed, and they'll be frank), and a short presentation on how you'd spend your first 90 days.`,
    },
    {
      key: "customer-success-manager",
      title: "Customer Success Manager",
      department: "Customer",
      team: "Customer Success",
      location: "Remote (UK)",
      address: { country: "United Kingdom" },
      isRemote: true,
      workplaceType: "Remote",
      body: `## The job

You'll look after around 180 of our larger customers: the wholesalers, contractors and agencies who send hundreds of invoices a month through Quarrylane and who notice immediately when something isn't right. Your job is to make sure they get their money faster than they did before us, and that they can see it.

This is a remote role anywhere in the UK. The Customer Success team is seven people, spread from Aberdeen to Exeter. We meet in London once a quarter, and you'll occasionally visit customers in person, especially the ones with warehouses worth seeing.

## What you'll do

- Onboard new accounts with our implementation team, then take over once they're live
- Run a review with each customer every quarter, built around three numbers: days to payment, invoices chased, and money advanced
- Spot the warning signs early, like a customer who has stopped connecting their bank feed or keeps switching off reminders for the same debtor
- Handle the escalations that support can't, usually involving a disputed invoice and an unhappy person on both ends
- Feed what you learn back to product, with names, numbers and examples rather than adjectives
- Renew annual contracts, and expand the accounts that would genuinely benefit from early payment

We measure the team on net revenue retention and on a much simpler question, asked to every customer twice a year: would you notice if we disappeared?

## You'll need

- Two or more years in customer success or account management at a software company
- Confidence talking about cash flow with business owners. You don't need to be an accountant, but you should be comfortable with an aged-debt report
- Good organisation. A portfolio of 180 accounts needs a system, not a memory
- The ability to deliver bad news early and clearly

## Useful, not essential

- Experience in fintech, lending or accounting software
- Experience with trades or wholesale businesses

## The numbers

£42,000 to £50,000 a year. Your home broadband is on us, and so is the train fare when you come to London.

## How we hire

A call with Sam, who leads the team. A role-play where you run a quarterly review with an account that has quietly stopped using early payment. A conversation with two current CSMs.`,
    },
    {
      key: "support-specialist",
      title: "Customer Support Specialist",
      department: "Customer",
      team: "Support",
      location: "Cardiff, Wales",
      address: { locality: "Cardiff", region: "Wales", country: "United Kingdom" },
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## The job

Our support team works from a small office near Cardiff Central, and answers around 2,500 questions a week from customers who would much rather be doing their actual job. Most are quick: why didn't this reminder go out, where's my early payment, how do I connect a second bank account. Some are not, and need patience, judgement and a calm voice on the phone.

You'll answer them by chat, email and phone, during office hours, Monday to Friday. The role is hybrid: three days a week in the Cardiff office, two from home once you've finished your first month of training. No experience in finance needed; we'll teach you the products. What we're looking for is someone who writes clearly, keeps their head when a customer is cross, and gets a little satisfaction from fixing things properly the first time.

Welsh speakers are very welcome. About one call in twenty is in Welsh, and right now only two of us can take it.`,
    },
    {
      key: "financial-controller",
      title: "Financial Controller",
      department: "Finance",
      team: "Finance",
      location: "London",
      address: LONDON,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "UK", currency: "GBP", min: 80000, max: 95000 }] },
      body: `## The job

We sell software to help small businesses get paid. We also lend money against their invoices. That makes our own books more interesting than most startups': subscription revenue, fee income, a growing receivables book funded partly by a debt facility, and a lender who reads our monthly covenant pack very closely.

You'll own the accounting for all of it. You'll report to our CFO, Rachel, and lead a team of two: a management accountant and a finance assistant. Office days are Tuesday and Thursday, in Shoreditch.

## What you'll do

- Run month-end close and get it from ten working days to five. Our ledger team is building tools to help; you'll tell them what you need
- Prepare the monthly covenant reporting for our lenders, and make sure we never get near a breach without knowing it weeks ahead
- Own the statutory accounts and the annual audit for our UK and Irish entities
- Account properly for early payment: impairment provisions under IFRS 9, fee recognition, and the treatment of invoices that go bad
- Build the controls a growing, regulated company needs, before we need them
- Look after VAT, corporation tax and R&D tax credits with our external advisers
- Partner with the Risk team on provisioning, so the numbers in their models and the numbers in our accounts tell the same story

The finance stack is modest: an accounting package, a consolidation spreadsheet that should be retired, and read access to our data warehouse. You'll have a say in what replaces the spreadsheet.

## You'll need

- A UK accounting qualification (ACA, ACCA or CIMA) and at least three years post-qualification
- Experience in a lending business, a bank or a fintech, ideally with a receivables book and debt funding
- Hands-on knowledge of IFRS 9, including expected credit loss models
- Experience leading an audit from the company side, and preferably from the audit side too
- Enough comfort with data to write a little SQL, or the willingness to learn from our data team

## Useful, not essential

- Experience of a fundraise or a debt facility renegotiation
- Exposure to FCA regulatory returns

## The numbers

£80,000 to £95,000 a year.

## How we hire

A call with Rachel. A practical session with our management accountant, working through a simplified version of our covenant pack. A final conversation with our CEO and our Chair of the audit committee.`,
    },
    {
      key: "compliance-officer",
      title: "Compliance Officer (Payments)",
      department: "Legal & Compliance",
      team: "Compliance",
      location: "London",
      address: LONDON,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## The job

Quarrylane holds an FCA authorisation as a payment institution, which lets us move customers' money when invoices are paid through us. It also means safeguarding, anti-money-laundering controls, complaints handling, and the occasional letter from the regulator that ruins a Thursday. We take all of it seriously, and we'd like to take it a little less manually.

You'll join our compliance team of three and report to Gareth, our MLRO. The role is hybrid, with office days on Tuesdays and Thursdays in Shoreditch.

## What you'll do

- Run our safeguarding arrangements day to day: daily reconciliations, the annual safeguarding audit, and the controls that stop customers' funds ever mixing with ours
- Review onboarding and transaction monitoring alerts, and decide which ones are a builder being paid by a new client and which ones need a closer look
- Draft suspicious activity reports when they're needed, and keep the records that prove we thought about the ones we didn't file
- Keep our policies current as the FCA changes its expectations, including the Consumer Duty, which applies to some of what we do
- Help engineering build compliance into the product, so that a rule becomes a check in the code rather than a spreadsheet someone remembers to open
- Prepare regulatory returns and support the board's compliance reporting

## You'll need

- Three or more years in compliance at an FCA-authorised payment institution, e-money institution or bank
- Working knowledge of the Payment Services Regulations, the Money Laundering Regulations and safeguarding requirements
- Experience reviewing alerts and making defensible decisions, written down so someone can follow your reasoning a year later
- Clear writing, for the board, the regulator and engineers, who all want different things from the same paragraph
- A practical temperament. We need rules that work for a plumber, not just for a policy document

## Useful, not essential

- An ICA qualification or equivalent
- Experience with lending, invoice finance or consumer credit regulation

## How we hire

A conversation with Gareth. A case study built around a real (anonymised) alert and a safeguarding break. A meeting with our CFO and our General Counsel.`,
    },
    {
      key: "talent-partner",
      title: "Talent Partner",
      department: "People",
      team: "Talent",
      location: "London",
      address: LONDON,
      isRemote: null,
      workplaceType: null,
      body: `## The job

We plan to hire about 45 people next year, roughly half of them engineers and the rest across sales, risk, compliance and support. You'll run hiring end to end for a good share of those roles, as one of two talent partners reporting to our Head of People, Laura.

That means writing the ads (not like this one; better), sourcing candidates who aren't looking, running the process, and telling people promptly when the answer is no. We reply to every applicant, and we'd like it to stay that way at twice the volume. We also want hiring managers to stop treating interviews as a chat, so you'll help them design structured ones.

You'll need three or more years recruiting in-house or at an agency, ideally including technical roles, and a habit of measuring your own pipeline. Experience hiring across both the UK and the EU is a plus. Where you work is something we'll agree with you: most of our people side is in Shoreditch a couple of days a week.`,
    },
    {
      key: "content-marketing",
      title: "Content Marketing Lead",
      department: "Marketing",
      team: "Content",
      location: "London",
      address: LONDON,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## The job

Small-business owners search for help at strange hours with very specific questions. "How do I politely ask for payment." "Can I charge interest on a late invoice." "Customer says cheque is in the post, what now." We'd like Quarrylane to give the most useful answer to every one of them, and to be the name they remember.

You'll lead our content: the guides, the templates, the emails, the newsletter, and the occasional piece of research that gets picked up by the trade press. You'll start as a team of one with a freelance budget, and grow it. You'll report to Jonah, our Head of Marketing. Office days are Tuesdays and Thursdays.

## What you'll do

- Own our library of practical guides on getting paid, and rewrite the ones that are currently longer than they are useful
- Write and commission content for specific trades. What works for a design agency does not work for an electrician
- Publish our quarterly Late Payment Index, built from anonymised data across 41,000 businesses, with our data team
- Run the customer newsletter, which 60,000 people get and about 40% actually open. We'd like that kept up
- Measure what you publish against sign-ups, not page views
- Brief and edit a small pool of freelancers, several of whom used to run trade businesses themselves

Your first project will be the template library. We have 23 reminder templates. Nine of them are good. The rest were written by whoever was free that afternoon, and it shows.

## You'll need

- Five or more years writing or editing for a living, at least two of them in content marketing for a business audience
- A clear, plain, slightly dry style. If you've read this far, you know the one
- Experience with search: how people actually phrase questions, and how to answer them without writing for robots
- Comfort with numbers, enough to turn a data set into a story without overclaiming
- Good judgement about tone around money, debt and stress

## Useful, not essential

- Experience writing for trades, hospitality or small-business owners
- Video or audio production

## The numbers

£60,000 to £70,000 a year.

## How we hire

A call with Jonah. A short paid writing exercise (we'll pay £250 for about three hours). A conversation with our Head of Product and one of our customer success team.`,
    },
    {
      key: "mobile-engineer",
      title: "Mobile Engineer (React Native)",
      department: "Engineering",
      team: "Mobile",
      location: "Remote - European Union",
      address: { country: "European Union" },
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "EU", currency: "EUR", min: 70000, max: 90000 }], equity: true },
      body: `## The job

Two thirds of our customers' sessions happen on a phone, and our app is where an electrician checks who has paid between two jobs, or accepts an early payment in a car park. It's a React Native app used by about 25,000 people a week, with a 4.6 rating we'd like to see go up rather than down.

You'll be the third mobile engineer, in a small team that also includes a designer and a product manager. You'll report to Lukas, who leads Mobile from Vienna. You can work from anywhere in the European Union.

## What you'll do

- Rebuild the invoice list so it loads instantly on a five-year-old Android phone with one bar of signal
- Ship offline support for raising invoices and recording cash payments on site
- Add push notifications that people actually want: "Café Lune just paid £430" rather than "You have an update"
- Own release management and crash monitoring, and keep our crash-free rate above 99.7%
- Work with the backend teams on APIs that are designed for mobile rather than borrowed from the web
- Help decide when a screen should stay in React Native and when it's worth writing a native module instead

## The team

Lukas has led mobile for three years and still writes code most days. Inês, the other engineer, joined from a ride-hailing app and has strong views on list virtualisation. You'll be on a shared on-call rota with the web team, one week in eight, and the app is released every two weeks on a Tuesday. Nobody releases on Fridays. We meet as a whole engineering department twice a year, and as a mobile team whenever there's an excuse.

## You'll need

- Three or more years building mobile apps, at least two of them in React Native with TypeScript
- Experience shipping to both app stores, including the review process and its surprises
- An understanding of what's happening on the native side, enough to debug an iOS or Android build without despair
- Care for performance, measured on real, cheap devices

## Useful, not essential

- Native iOS or Android experience in Swift or Kotlin
- Experience with offline-first data sync

## The numbers

€70,000 to €90,000 a year, plus share options.

## How we hire

A call with Lukas. A paired session on a small feature in a copy of our app. A conversation with our designer and a backend engineer.`,
    },
  ],
};
