// Cobaltfern: invented. Payroll and benefits administration for Canadian restaurants and other
// shift-based employers. Toronto.
import type { CompanySpec } from "../types";

const TORONTO = { locality: "Toronto", region: "Ontario", country: "Canada" };

export const cobaltfern: CompanySpec = {
  slug: "cobaltfern",
  urlSegment: "cobaltfern",
  style: { headings: "bold", boldInHeadings: false, lists: "li", paragraphAttr: false, spacer: false },
  about: `## Hi, we're Cobaltfern

If you've ever worked a Saturday double at a busy restaurant, you know the moment at close when someone has to work out the tip pool. Who was on the floor, who was on the line, who left at nine, who stayed to mop. Then, two weeks later, someone has to turn all of that into a cheque or a deposit that's correct, on time, and taxed properly. That someone is usually the owner, at midnight, with a calculator.

Cobaltfern does that part for them. We run payroll and benefits for restaurants, cafés, bars, bakeries, hotels and other shift-based employers across Canada. We handle tip pooling the way each workplace actually does it, payroll across multiple provinces, and a sync with the scheduling tools managers already use, so hours flow straight into pay.

We're about 60 folks, based in a bright (if slightly creaky) office above a bike shop on Queen Street West in Toronto. Around 1,400 employers and 38,000 workers get paid through us every two weeks. Many of us have worked in kitchens or on the floor ourselves, and it shows in what we build and how we talk to customers.`,
  benefits: `## The good stuff

- Extended health and dental coverage for you and your family, starting on day one
- RRSP matching up to 4% of your salary
- Three weeks of vacation to start, plus our office closing between Christmas and New Year's
- A $750 yearly wellness account for whatever keeps you well: a gym, a therapist, running shoes
- Parental leave top-up to 85% of your salary for up to six months
- A monthly dining credit to spend at one of our customers' restaurants (research, technically)
- Transit or bike-share costs covered for anyone who comes into the office

Cobaltfern welcomes applicants of every background, identity and ability. If you need an accommodation at any point in our hiring process, just let us know and we'll sort it out together.`,
  jobs: [
    {
      key: "payroll-specialist",
      title: "Payroll Specialist",
      department: "Payroll Operations",
      team: "Payroll Services",
      location: "Toronto, ON",
      address: TORONTO,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Canada", currency: "CAD", min: 58000, max: 68000 }] },
      body: `## About the role

Our software does most of the heavy lifting, but payroll for shift workers will always have a human side. A server who worked in two locations in two provinces in the same pay period. A cook who wants to know why their vacation pay looks different this cheque. A bakery that forgot to tell us about a new hire until the morning of pay day. Our Payroll Specialists are the folks who make sure all of those people still get paid correctly and on time.

You'll join a team of six specialists led by Marisol, who spent twelve years running payroll for a hotel group before she came to us. Each specialist looks after a book of around 120 employers. You'll work from our Toronto office on Tuesdays and Wednesdays, and from home the rest of the week.

## What you'll be up to

- Reviewing and approving payroll runs for your employers before they go out, and catching the things that look off, like a dishwasher with 96 hours in a week
- Answering payroll questions from owners, managers and sometimes their staff, by email and phone, in plain language
- Handling the year-end crunch: T4s, RL-1s for our Quebec employers, and amendments when something needs fixing
- Issuing Records of Employment when people leave, and helping managers understand which code to pick (it matters more than people think)
- Keeping on top of remittances to the CRA and Revenu Québec, plus provincial employer health taxes
- Spotting patterns in the questions you get, and telling our product team so we can fix the cause instead of answering the same email forever

## What you bring

- At least two years of hands-on Canadian payroll experience, ideally with hourly or shift-based workers
- A solid understanding of statutory deductions, vacation pay and public holiday pay rules, in Ontario at minimum
- Your PCP designation, or you're working toward it. We'll pay for the courses either way
- A calm, kind manner on the phone with someone who's worried about their rent
- Careful attention to detail. You double-check because you care, not because someone's watching

## Nice-to-haves

- Experience with multi-province payroll, especially Quebec
- Familiarity with how tip pools and tip-outs work in restaurants
- French, at any level. A few of our Montréal customers will be delighted

## Pay

The salary range for this role is $58,000 to $68,000 a year, depending on your experience and designations.`,
    },
    {
      key: "senior-software-developer",
      title: "Senior Software Developer, Tips & Pooling",
      department: "Engineering",
      team: "Tips & Pooling",
      location: "Toronto, ON",
      address: TORONTO,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Canada", currency: "CAD", min: 125000, max: 150000 }], equity: true },
      body: `## About the role

Tips are wages, and for a lot of restaurant workers they're the biggest part of their pay. Getting them right is a big deal. It's also surprisingly hard, because no two restaurants share tips the same way. One splits the pool by hours worked. Another weights it by role, so servers get more points than bussers. A third gives the kitchen a flat 3% of sales. A fourth does all of the above, but only on weekends, and only after the manager has taken out credit card fees, which, by the way, they're not allowed to do in Ontario.

The Tips & Pooling team builds the engine that takes all of that, plus shift data from scheduling tools and sales data from point-of-sale systems, and turns it into exact, explainable amounts on each worker's pay stub. We'd love a senior developer to help us take it to its next stage.

You'll be one of four developers on the team, alongside a product manager and a designer, and you'll report to Anika, our engineering lead. We work from the Toronto office on Tuesdays and Thursdays, and the rest of the week is up to you.

## What you'll be up to

- Redesigning how tip-pooling rules are modelled. Right now each new kind of rule means new code. We'd like owners and managers to be able to describe their own policy, safely, without filing a ticket
- Making every tip amount explainable. When a line cook asks why they got $212.40 and not $230, any of us should be able to show the calculation, step by step, in under a minute
- Building guard rails for the law. Provinces have different rules about who can share in a tip pool and what employers can deduct, and the engine should refuse to do anything illegal, politely
- Handling the messy reality of shift data: missed punches, split shifts, people who clock in at one location and out at another
- Improving performance for our biggest customers, a group of 30 restaurants that runs a single shared pool across all of them every night
- Mentoring two intermediate developers, reviewing code with care, and helping us keep a codebase we're proud of
- Joining our on-call rotation, which is about one week in five. Pay days are when things are most likely to go wrong, so on-call follows the payroll calendar rather than the weekly one

## What you bring

- Six or more years of professional software development, with real experience owning back-end systems in production
- Strong skills in Ruby on Rails or a similar web framework, and in PostgreSQL. You don't need to know Rails already if you know a comparable stack deeply
- Experience with money in software: rounding, precision, audit trails, and why you never store dollars as floats
- A knack for turning tangled business rules into clear, well-tested code that other people can change confidently
- Patience and curiosity about the people using what you build. You'll spend time on calls with restaurant managers, and maybe the odd evening shift watching how a pool really gets worked out
- Clear communication, written and spoken, and kindness in code review

## Nice-to-haves

- Experience building rules engines, domain-specific configuration or policy systems
- Background in payroll, accounting or other regulated financial software
- Experience integrating with point-of-sale or scheduling systems
- Time spent working in hospitality yourself. Several of us have, and it really helps

## Our stack

Ruby on Rails and PostgreSQL on the back end, React and TypeScript on the front end, background jobs on Sidekiq, and everything deployed to a major cloud provider's Canadian region, because our customers' payroll data stays in Canada. We ship to production several times a day and run property-based tests over the pooling engine every night against a few million generated shifts.

## Your first few months

In your first month, you'll pair with each person on the team, ship a couple of small fixes, and shadow a payroll run from start to finish with our Payroll Specialists. By month three, you'll have proposed (and we'll have argued about, nicely) a new model for tip-pooling rules. By month six, we hope the first restaurants will be running on it.

## Pay and equity

The salary range is $125,000 to $150,000 a year, plus stock options.

## How we hire

A 30-minute call with Anika, a two-hour paired session where we work through a real (anonymised) tip-pool bug together, a conversation with our product manager and designer, and a final chat with our CTO, Dev. We try to wrap things up within three weeks and we'll give you feedback whatever the outcome.`,
    },
    {
      key: "people-ops-generalist",
      title: "People Operations Generalist",
      department: "People",
      team: "People Operations",
      location: "Toronto, ON",
      address: TORONTO,
      isRemote: false,
      workplaceType: "OnSite",
      body: `## About the role

We help other employers look after their people, so it would be pretty embarrassing if we didn't look after our own. We're about 60 folks today and expect to be close to 90 by the end of next year, and our People team (currently Josée, our Head of People, and a part-time contractor) needs a hand.

You'll be our first full-time People Operations Generalist. You'll be the friendly, organized person behind onboarding, benefits, policies, the HR side of payroll, and a hundred small questions a week. This one is in the office five days a week, because most of it is about being around for people: the new hire on their first morning, the manager with an awkward question, the developer who just wants to know how parental leave works.

## What you'll be up to

- Running onboarding and offboarding from offer letter to last day, so every new person feels expected and every leaver leaves on good terms
- Looking after our benefits plan and RRSP program, and being the person folks come to when a claim gets stuck
- Keeping our HR records and our own payroll inputs accurate (yes, we run our own payroll through Cobaltfern; yes, the irony is noted)
- Updating our employee handbook and policies as we grow and as Ontario's employment standards change
- Helping plan our twice-yearly team gatherings and the smaller moments that make a workplace feel like one
- Supporting managers through performance conversations and accommodation requests, with Josée's guidance
- Pulling together simple people data: headcount, turnover, time to hire, and how many of us actually take our vacation

## What you bring

- Two to four years in an HR or people operations role, ideally at a growing company
- A good working knowledge of Ontario's Employment Standards Act and human rights obligations
- Excellent organization and follow-through. Things don't fall through the cracks with you around
- Warmth, discretion, and good judgement about what should stay confidential
- Comfort with HR software and spreadsheets, and an instinct to automate the tasks you do every week

## Nice-to-haves

- A CHRP designation or progress toward one
- Experience in hospitality, where a lot of our customers' world comes from
- Experience supporting employees in more than one province

## How we hire

A friendly call with Josée, a conversation with two managers you'd support, and a short practical exercise where you plan a new hire's first week. We'll share all the details ahead of time, no surprises.`,
    },
    {
      key: "implementation-specialist",
      title: "Implementation Specialist",
      department: "Customer Experience",
      team: "Implementation",
      location: "Remote (Canada)",
      address: { country: "Canada" },
      isRemote: true,
      workplaceType: "Remote",
      body: `## About the role

Switching payroll providers is nerve-wracking for any employer. For a restaurant owner who's already juggling suppliers, staffing and a broken walk-in fridge, it can feel like one thing too many. Our Implementation Specialists take that worry away. You'll guide new customers from the day they sign to their first payroll run with us, and make sure that first run is perfect.

This is a remote role, open to folks anywhere in Canada. You'll be part of a team of five, led by Theo, and you'll work most closely with our sales and payroll teams. We get together in Toronto twice a year, with travel covered.

## What you'll be up to

- Running kick-off calls with new customers, usually the owner and whoever has been doing payroll until now
- Collecting and checking everything we need to set them up: employee records, year-to-date earnings, tax accounts, banking details, and their tip-pooling policy in their own words
- Translating that policy into our tip-pooling settings, then running it side by side against their last few pay periods until the numbers match
- Connecting their scheduling tool so hours flow straight into payroll, and troubleshooting when they don't
- Training managers on approving hours and owners on reading their reports, in a way that sticks
- Handing each account over to our Payroll Specialists with notes good enough that nobody has to ask the customer the same question twice

You'll usually have eight to twelve implementations on the go, each lasting three to five weeks. Busy seasons are January, when everybody wants a fresh start, and the weeks before patio season.

## What you bring

- Two or more years in implementation, onboarding or a similar customer-facing role at a software company
- A good grasp of Canadian payroll basics, or real enthusiasm to learn them quickly. We'll train you
- Strong project management skills and the ability to keep many small timelines moving at once
- Patience and clarity when explaining technical things to people who are busy and a bit stressed
- Comfort with spreadsheets and messy data. You'll clean up a lot of imported employee files

## Nice-to-haves

- Hospitality experience, front or back of house
- Payroll experience at a restaurant group or a payroll provider
- French. Quebec is one of our fastest growing provinces

## Pay

The salary range for this role is $60,000 to $72,000 a year. We also send you a home-office setup and cover your internet.`,
    },
    {
      key: "bookkeeper-contract",
      title: "Bookkeeper (6-month contract)",
      department: "Finance",
      team: "Accounting",
      employmentType: "Contract",
      location: "Montréal, QC",
      address: { locality: "Montréal", region: "Quebec", country: "Canada" },
      isRemote: null,
      workplaceType: null,
      body: `## About the role

We're opening a small Montréal office this winter, and we need help keeping our books tidy while our finance team grows. This is a six-month contract, roughly 30 hours a week, with a chance to extend.

You'll handle accounts payable and receivable, reconcile our bank and credit card accounts every month, prepare GST/HST and QST filings for review, and help our controller get month-end closed on time. You'll also keep track of the expenses that come with setting up a new office, which, so far, is mostly chairs.

We're looking for someone with three or more years of bookkeeping experience in Canada, good knowledge of Quebec sales tax, and comfort with cloud accounting software. Bilingual in French and English is a real plus. Our Montréal space is in the Mile End, and we'll work out together how much of the week you spend there.`,
    },
    {
      key: "vp-finance",
      title: "VP Finance",
      department: "Finance",
      team: "Finance",
      location: "Toronto, ON",
      address: TORONTO,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## About the role

Cobaltfern moves a lot of money that isn't ours. Every two weeks, our customers fund their payroll with us, and we send it on to their employees, the CRA, Revenu Québec and a list of benefits providers. On a typical pay day that's about $64 million, held in trust for a few hours or a few days. Getting that right, every time, is the foundation of everything we do.

We're now looking for our first VP Finance to lead our finance function as we grow from 60 to around 150 people over the next two years and prepare for our next funding round. You'll report to our CEO, Nadia, sit on our leadership team, and work closely with our board. The role is hybrid, with two days a week at our Toronto office.

## What you'll be up to

### Running the money

- Owning our trust accounts and the controls around client funds, including daily reconciliations, the relationships with our banking partners, and the processes that make sure a late customer deposit never becomes a late employee pay day
- Building our treasury policy: how much float we hold, where, and how we manage the timing gap between customers funding payroll and employees getting paid
- Leading our annual audit and the separate review of our trust accounts

### Planning and reporting

- Turning our current spreadsheet model into a proper planning process, with budgets that managers own and understand
- Producing monthly board reporting that tells the story honestly, including unit economics by customer size and province
- Getting our month-end close down to a predictable five business days

### Growing the team and the company

- Leading and growing a team of three: a controller, a senior accountant, and our Montréal bookkeeper
- Getting us ready for our Series B, from the data room to the diligence questions you already know are coming
- Working with our CTO on finance systems that will scale, and with our People team on compensation bands and equity
- Being a thoughtful partner to every team lead on headcount, pricing and the trade-offs between them

## What you bring

- A CPA designation and ten or more years of finance experience, including at least three in a senior leadership role
- Experience at a fintech, payments company, payroll provider or bank, where you managed client money held in trust or a similar regulated arrangement
- A track record of building finance functions at growing, venture-backed companies, and of leading audits and fundraising processes
- Deep comfort with Canadian tax and regulatory requirements, including multi-province operations
- The ability to explain financial trade-offs clearly to people who aren't finance experts, and to listen when they push back
- A collaborative, steady style. Our pay days are high-stakes, and we want a leader who keeps the room calm

## Nice-to-haves

- Experience with payroll remittances and the CRA's requirements for payroll service providers
- Familiarity with the hospitality industry and its tight margins
- French, for working with our growing Quebec team and customers

## A bit about the team you'll join

Our finance team is small, careful and kind. Rohan, our controller, has been with us since we were twelve people and knows where every number comes from. Mei-Lin, our senior accountant, built our trust reconciliation process and would love someone to help her make it less manual. They're both excited to have a leader who'll help them grow.

## Where things stand today

We're profitable on a monthly basis in our two largest provinces and close to it overall. Revenue grew a little under 70% last year, almost all of it from restaurants and cafés that came to us by word of mouth. Our biggest financial risks are the ones you'd expect: concentration in one industry with thin margins, a few large customers who fund payroll at the very last minute, and the seasonality of patios and ski resorts. We'd like you to tell us which ones we're underestimating.

## How we hire

You'll meet Nadia first, then Rohan and Mei-Lin, then two of our board members. We'll also ask you to walk us through how you'd approach your first 90 days, using a simplified version of our financials that we'll share with you under NDA. We know senior searches can drag, so we'll be upfront about timing at every step.`,
    },
  ],
};
