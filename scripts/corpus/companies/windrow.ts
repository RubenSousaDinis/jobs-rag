// Windrow: invented. UK home energy installer (batteries, solar, heat pumps), Leeds.
import type { CompanySpec } from "../types";

const LEEDS = { locality: "Leeds", region: "England", country: "United Kingdom" };
const BRISTOL = { locality: "Bristol", region: "England", country: "United Kingdom" };

export const windrow: CompanySpec = {
  slug: "windrow",
  urlSegment: "windrow",
  style: { headings: "bold", boldInHeadings: false, lists: "li", paragraphAttr: false, spacer: false },
  about: `## Who we are

Windrow fits home batteries, rooftop solar and heat pumps in people's houses. We started in 2016 with two vans in Leeds and a man who used to be a gas engineer. We now employ about 250 people, we work out of depots in Leeds, Bristol and Glasgow, and last year we completed just over 6,400 jobs.

We do the work ourselves. We don't sell your details on to a subcontractor and hope for the best, and we don't do the hard-sell at the kitchen table. Our surveyors are paid a salary, not a commission on the size of the system, which is why we sometimes tell people their roof is wrong for solar or that a heat pump makes no sense until the loft is insulated.

Half our work is straightforward: a battery in a garage, a day's job. The other half is older housing stock in the North and in Scotland, where nothing is where the drawings say it is. We'd rather take an extra hour and leave a house tidy than hit a target.`,
  benefits: `## What we offer

- 25 days' holiday plus the eight bank holidays, going up by a day for every two years you're here
- Company pension, 5% from us
- Paid overtime at time and a half after 40 hours, and double time on a Sunday
- All tools, PPE and workwear provided, and replaced when they wear out rather than when a budget allows
- Private healthcare cash plan covering dental, optical and physio, which the installers use most
- Death in service cover at four times salary
- A £500 bonus if you refer someone and they stay six months
- An electric van or a salary sacrifice car scheme, depending on the role

Windrow is a Disability Confident employer and we're happy to make adjustments for interviews or for the job itself. If you want to ask about one before you apply, say so in your application and we'll ring you.`,
  jobs: [
    {
      key: "battery-installer-leeds",
      title: "Battery Storage Installer (Contract)",
      department: "Operations",
      team: "Installations North",
      employmentType: "Contract",
      location: "Leeds",
      address: LEEDS,
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Leeds", currency: "GBP", min: 950, max: 1150, interval: "1 WEEK" }] },
      body: `## The work

We're after qualified electricians to fit home batteries across West and North Yorkshire on a self-employed contract basis. Most days it's one install: a 5 to 15 kWh battery and a hybrid inverter in a garage, utility room or loft, tied into an existing consumer unit, with a smart meter and a CT clamp on the incomer. Some days it's a battery going in alongside solar panels another crew put up last week.

You'll be out of our depot in Hunslet. Van loaded by half seven, usually one address a day, occasionally two small ones. Most jobs are within 45 minutes' drive.

## What you need

- A recognised electrical qualification: NVQ Level 3 in electrotechnical work, or City & Guilds 2365 plus AM2
- 18th Edition (BS 7671) wiring regulations certificate, current amendment
- 2391 inspection and testing, or the older 2394/2395
- At least two years' experience of battery storage or solar PV installs in domestic properties, with real examples you can talk through
- ECS or JIB card, and your own hand tools and test instruments, calibrated
- Full UK driving licence
- Your own public liability insurance and UTR, since this is a contract role

Helpful but not essential: G99 or G98 application experience, three-phase work, and manufacturer training on any of the common battery brands. We'll put you through ours either way.

## What a week looks like

- Monday: toolbox talk at the depot, 20 minutes, then out
- Tuesday to Friday: installs, with the schedule in the app by 5pm the day before
- Paperwork the same day: test results, photos of the earthing arrangement and the isolator, and the certificate uploaded before you leave site
- Occasional Saturday work, paid at the same day rate, never without asking first

## Pay and terms

£950 to £1,150 a week, depending on what you've done before and what you can work unsupervised. Paid weekly, by self-billing invoice, every Friday for the week before. A liveried van, fuel card and consumables are supplied. We pay for your manufacturer training days.

This is a rolling contract. We've had contractors with us four years. If you'd rather be employed, tell us at interview, we take people on permanently as well.

## How to apply

Send us your qualifications and a note on the last three battery jobs you did: what was there before, what you put in, anything that went wrong. One of our install managers will ring you within a few days. Interview is a chat at the depot and a practical walk-through on a rig we keep there.`,
    },
    {
      key: "battery-installer-bristol",
      title: "Electrician, Home Batteries & Solar (Contract)",
      department: "Operations",
      team: "Installations South West",
      employmentType: "Contract",
      location: "Bristol",
      address: BRISTOL,
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Bristol", currency: "GBP", min: 1000, max: 1200, interval: "1 WEEK" }] },
      body: `## In short

Self-employed electrician, Bristol depot, £1,000 to £1,200 a week, batteries and solar in people's homes. Van and fuel card provided. Read on if that sounds like you.

## Why we're hiring

Our South West team has gone from four crews to eleven in two years, and the mix has shifted. Two years ago nearly everything was new solar. Now about six jobs in ten are a battery going into a house that already has panels on the roof, often fitted by someone else, sometimes fitted badly. That's a different kind of day: more fault-finding, more talking to the customer, more judgement about what you can safely connect to.

We need people who are comfortable making that call on their own in a stranger's house, and sensible enough to ring the depot when it isn't right.

## Qualifications and experience

- NVQ Level 3 or equivalent, plus 18th Edition and 2391 (or 2394/2395)
- Two years or more fitting home batteries, hybrid or AC-coupled, and solar PV
- Working at height: a current ladder and tower awareness ticket, or we'll book you on one
- Confident with G98 notification and with applying for G99 where a system needs it
- ECS card, own tools, calibrated test gear, public liability cover and a UTR
- Clean enough driving licence for a company van

A plumbing or multi-skilled background is a bonus: some of our customers add a heat pump later, and crews who can do both parts are useful.

## Patch and schedule

Bristol, Bath, Gloucester, Swindon, Taunton and sometimes down into Devon. Anything over 90 minutes' travel each way is paid as a travel day on top. Our planners give you the week by Friday afternoon. Four-day weeks are available if you'd rather work ten-hour days.

## How we treat contractors

- Weekly self-billing, paid Friday, no 30-day terms and no chasing
- If a customer cancels on the day and we can't fill the slot, you're paid for it
- Materials on site before you arrive, or it's our problem to fix, not yours
- Two paid training days a year, usually manufacturer courses

## The safety bit

We stop work for weather on roofs, we never ask anyone to work live, and our supervisors do unannounced site visits a couple of times a month. If you think that's over the top, this isn't the right place.

## Applying

Email us your certificates and a short description of your last job. We'll call, then invite you to the depot in St Philips for a chat and a practical. We can usually get someone started within three weeks.`,
    },
    {
      key: "hs-manager",
      title: "Health & Safety Manager",
      department: "Operations",
      team: "Health & Safety",
      location: "Leeds",
      address: LEEDS,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "UK", currency: "GBP", min: 55000, max: 65000 }] },
      body: `## The job

About 160 people go into other people's homes for us every week. They work on roofs, in loft spaces, with 400 V supplies, with lithium batteries and with F-gas refrigerants. Nobody has been seriously hurt in nine years and we intend to keep it that way, which takes more than a folder of policies.

You'd lead health and safety across all three depots, reporting to our Operations Director. One safety advisor reports to you, based in Glasgow.

## Day to day

- Own the safety management system: risk assessments, method statements, permits for hot works and for work at height
- Get out on site. We expect you out of the office two days a week, visiting live jobs unannounced and talking to the crews
- Investigate incidents and near misses properly, find the real cause, and close the actions out
- Run the training matrix for employed staff and contractors: asbestos awareness, working at height, manual handling, first aid, battery and electrical safety
- Keep us ready for a CDM or HSE inspection at any time, and handle the paperwork when a client's principal contractor audits us
- Report monthly to the board: leading indicators, not just accident counts

## What you'll need

- A NEBOSH Diploma, or a degree-level qualification plus Graduate membership of IOSH working towards Chartered
- Five years or more in health and safety in construction, electrical contracting or building services
- Real knowledge of CDM 2015, the Work at Height Regulations, LOLER and the Electricity at Work Regulations
- The confidence to stop a job, and the sense to know when you should
- A driving licence; you'll be in Bristol and Glasgow about once a month each

## Being straight with you

Our records are decent but our near-miss reporting is poor: 31 reports last year across 6,400 jobs, which we don't believe. A big part of your first year is getting people to tell us about the things that nearly went wrong, without anyone feeling they'll be blamed for it. If you've done that somewhere before, we'd like to hear how.

Hybrid: two days in the Leeds office, two on site, one at home.`,
    },
    {
      key: "installation-supervisor",
      title: "Installation Supervisor, Scotland",
      department: "Operations",
      team: "Installations Scotland",
      location: "Glasgow",
      address: { locality: "Glasgow", region: "Scotland", country: "United Kingdom" },
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Scotland", currency: "GBP", min: 42000, max: 48000 }] },
      body: `## What the role is

You'd run the day-to-day work of nine crews across the Central Belt, from our depot in Rutherglen. Batteries, solar and a growing number of heat pumps, in everything from new builds in East Kilbride to 1890s tenements in Govanhill with no loft and a shared close.

It's a hands-on supervisory job, not a desk one. Most days you'll be in the van visiting three or four sites, signing off completed work, sorting the jobs that have gone sideways, and doing a quality audit on one install picked at random.

## Responsibilities

- First point of call for the crews when a house isn't what the survey said
- Quality checks on finished installs: a third of all jobs get a physical inspection, and you'll do most of them
- Toolbox talks and site safety spot checks, working with our health and safety team in Leeds
- Sign off contractors' certificates and test results before they go to the customer
- Handle the awkward customer visits, the ones where someone is unhappy and wants to see a manager
- Help the planners understand what's realistic. A tenement battery install is not a day's work and the schedule shouldn't say it is

## Who we're looking for

- Time-served electrician or heating engineer, with 18th Edition if you're electrical
- NEBOSH General Certificate, or you're willing to sit it in your first six months at our cost
- Experience supervising installers or trades, even informally as a lead hand
- Scottish Building Standards and MCS paperwork won't be new to you
- Patient on the phone, blunt when it matters, and able to write a clear report
- Full driving licence; a company van comes with the job

## Hours and extras

Monday to Friday, 7:30 to 16:30, with one Saturday morning in five on the on-call phone (paid separately at £150 a weekend). Van, fuel card, phone and laptop supplied. Occasional overnight in Inverness or Aberdeen when we take work up there, hotel and meals paid.

## A word on the patch

Scotland is our smallest region and the one growing fastest, which means the processes are less settled here than in Leeds. If you like a job where somebody has already decided how everything is done, this one will frustrate you. If you'd rather have a say in it, our Regional Manager, Kirsty, has been waiting two years for someone to take the install side off her hands properly.

## Interview

A call, then a half day with us: an hour with Kirsty, a site visit with one of the crews, and a short written exercise where we give you a photo of a bad install and ask what you'd do about it.`,
    },
    {
      key: "heat-pump-designer",
      title: "Heat Pump System Designer",
      department: "Technical",
      team: "Design",
      location: "Leeds",
      address: LEEDS,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## The role

Most heat pumps that disappoint people were designed badly, not installed badly. The emitters were too small, the flow temperature was set at 55 degrees to make up for it, and the running cost came out worse than the old boiler. We'd rather not do that to anyone.

You'd sit in our technical team in Leeds and design the systems our installers fit: room-by-room heat loss, emitter sizing, pipework, cylinder, controls and the expected running cost at a flow temperature the pump can actually hit efficiently.

## What you'll be doing

- Heat loss calculations to BS EN 12831 from survey data, for around 12 to 18 houses a week
- Choosing the heat pump and sizing radiators or underfloor circuits so the system works at 40 to 45 degrees flow
- Hydraulic design: pipe sizing, pump duty, buffer or low-loss header where it's genuinely needed and not where it isn't
- MCS compliant paperwork and the Boiler Upgrade Scheme submissions
- Ringing surveyors when their numbers look wrong, and going out on survey yourself about twice a month
- Telling the sales team when a house isn't ready, and what the customer would need to do first

## What you need

- Experience designing domestic heat pump systems, or a strong background in domestic heating design moving across
- Comfortable with heat loss software and with checking its output by hand
- Understanding of building fabric, ventilation and where the common surveying mistakes hide
- Good written English: customers read your design summary and most of them aren't engineers

Qualifications we like to see, though we'll help you get any you're missing: Level 3 in air source heat pump systems, water regulations, and unvented hot water storage.

## Working here

Hybrid, three days in the Leeds office and two at home once you're settled. The technical team is six people and the mood is quiet and methodical. We pay for your CPD and we send two people a year to the heat pump trade show, which this year someone actually enjoyed.

## One thing we'd like to change

We don't yet go back and check whether our designs performed. About forty of our installs have monitoring on the heat side, and nobody has sat down with that data and compared it to what we predicted. We'd like whoever takes this job to do that in their first year, and to tell us where our assumptions are wrong, even if the answer is uncomfortable.`,
    },
    {
      key: "sales-consultant",
      title: "Home Energy Sales Consultant",
      department: "Sales",
      team: "South West",
      location: "Bristol",
      address: BRISTOL,
      isRemote: false,
      workplaceType: "OnSite",
      compensation: {
        tiers: [{ title: "Bristol", currency: "GBP", min: 35000, max: 55000, ote: true }],
        commission: true,
      },
      body: `## The job

You visit people at home, usually in the evening, work out what their house needs, and quote for it. Four or five appointments a day, booked for you by our contact centre, all of them people who asked us to come.

What we don't do is the three-hour sit-down and the price that drops every time the customer says no. Our prices are published. If the house isn't suitable, you say so and you leave. Every customer gets a survey afterwards, and the question we care about most is whether they felt pushed.

## What you need

- Experience selling in people's homes, or in retail where you talked people through a considered purchase
- Enough curiosity to learn how batteries, solar and heat pumps work. We train you over two weeks
- A full driving licence

## Pay

Base of £26,000 with uncapped commission, on-target earnings of £35,000 to £55,000. Commission is paid on installed jobs, not signed contracts, so you want the survey to be right.

Hours are Tuesday to Saturday, with most appointments between 10am and 7pm.`,
    },
    {
      key: "ops-planner",
      title: "Operations Planner",
      department: "Operations",
      team: "Planning",
      location: "Leeds",
      address: LEEDS,
      isRemote: null,
      workplaceType: null,
      body: `## The role

Every weekday we send out around thirty crews. A planner decides who goes where, in what order, with what materials on the van. Get it right and everyone finishes by four. Get it wrong and three customers wait in all day for nobody.

You'd be the fourth planner in our Leeds team, looking after the Yorkshire and North East patch.

## What the day involves

- Build next week's schedule from the job queue: match the work to the crews who are qualified for it, keep travel sensible, leave slack for the jobs that overrun
- Pick up today's problems: a crew member off sick, a part that didn't arrive, a survey that was wrong, a customer who isn't in
- Book scaffolding and any equipment hire
- Chase the paperwork crews owe us, politely and repeatedly
- Ring customers to move appointments, and do it before they ring us

## What makes someone good at this

- You've done scheduling, dispatch or service coordination somewhere: trades, field service, logistics, healthcare rotas
- You can hold a lot of moving pieces in your head without getting flustered
- You're decent on the phone with people who are annoyed, and you don't take it personally
- Confident with spreadsheets and quick to learn our planning system
- Knowing Yorkshire geography is a genuine advantage

## Hours

37.5 hours, Monday to Friday, 7:30 to 16:00 or 8:30 to 17:00. There's an on-call rota of one week in four for the early phone, paid as an allowance. Mostly office-based in Holbeck, with a day at home once you know the job.

## Who you'd work with

The planning team sits in the same room as the customer care advisors and across from the parts store, which is deliberate: most problems get solved by turning round in your chair. You'd report to Dawn, who has planned for us since there were six vans, and you'd spend your first fortnight sitting with each of the other planners in turn before you touch a schedule of your own.

## What we won't pretend

The job has bad days. When the weather turns in January and half the roof work stops, somebody has to decide which eleven customers get moved and ring all of them. It is also the job where you can see, by Friday, exactly what difference you made to thirty crews' weeks, and most people who do it here have stayed years.

## Applying

Send a CV, or just an email telling us about a time you had to reorganise a day's work at short notice and how it went. We'll ring you back, and the salary is the first thing we'll discuss, not the last.`,
    },
    {
      key: "customer-care",
      title: "Customer Care Advisor",
      department: "Customer",
      team: "Care",
      location: "Leeds",
      address: LEEDS,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "UK", currency: "GBP", min: 12.6, max: 13.5, interval: "1 HOUR" }] },
      body: `## What you'd do

You're the person customers speak to after the install. Calls and emails about the battery app, why the panels made less last month, when the engineer is coming back for the snag.

Around 60 contacts a day between the eight of us. Most are easy. Some are someone who has had three visits and is at the end of their patience, and those are the ones we judge ourselves on.

## You'll need

- Some experience in customer service. Retail and hospitality count
- Clear writing: twenty emails a day, short and in plain English
- Enough interest in the technical side to explain a self-consumption figure without a script
- A willingness to say we got it wrong

No energy or trade background needed. Our three-week induction covers the products, and you'll spend a day out with an install crew in your first month.

## Hours and pay

£12.60 to £13.50 an hour depending on experience, 37.5 hours a week on a rota between 8am and 6pm, with one Saturday in four and a day off in the week when you work one. Two days in Leeds, three at home after training.`,
    },
    {
      key: "software-engineer",
      title: "Software Engineer, Scheduling",
      department: "Technology",
      team: "Internal Tools",
      location: "Leeds",
      address: LEEDS,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "UK", currency: "GBP", min: 55000, max: 70000 }] },
      body: `## Why we need you

Our planners build thirty crews' weeks by hand in a tool we wrote in 2019 and have patched ever since. It does not know that a tenement battery install takes a day and a half, that two of our crews aren't ticketed for roof work, or that sending a van from Bradford to Ripon and back to Bradford is daft. The planners know all of that, and they carry it in their heads.

We want to put some of it in software. Not to replace the planners, who are better at this than any solver we'll build, but to stop them spending Friday afternoon on arithmetic.

## The work

- Extend our internal scheduling tool: crew skills and tickets, job duration estimates based on what jobs like it actually took, travel time, and warnings when a plan can't work
- Build the mobile job sheets the installers use on site, which need to work in a cellar with no signal and be usable with gloves on
- Pull the data together: job history, survey data, van stock, so we can tell which job types we consistently underestimate
- Sit with planners and installers regularly. You can't build this from the office

## Our setup

TypeScript across the board, React on the front end, Node and PostgreSQL behind it, hosted with a UK cloud provider. Small team: three engineers and a product manager who used to be a planner here. We deploy when something's ready, which is most days.

## What we're after

- Three or more years building web applications, full stack or close to it
- Pragmatism. This is internal software for 250 colleagues, not a product for millions, and the right answer is often the simple one
- Interest in optimisation and constraint problems, without needing a doctorate in them
- Willing to be in the Leeds office two days a week

If you've worked on field service, logistics or workforce scheduling before, say so. If you've only used tools like ours and hated them, that's useful too.

## How we hire

A 45-minute call with our head of technology, then a two-hour session where we show you the real scheduling screen, let a planner explain what annoys them about it, and talk through how you'd approach one of their complaints. No whiteboard algorithms. We'll tell you yes or no within two working days of that session.`,
    },
  ],
};
