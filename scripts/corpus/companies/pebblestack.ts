// Pebblestack: invented. Demand forecasting and replenishment for mid-size European grocery and
// pharmacy chains. Berlin HQ, Madrid office.
import type { CompanySpec } from "../types";

const berlin = { locality: "Berlin", region: "Berlin", country: "Germany" };
const madrid = { locality: "Madrid", region: "Community of Madrid", country: "Spain" };

export const pebblestack: CompanySpec = {
  slug: "pebblestack",
  urlSegment: "pebblestack",
  style: { headings: "h2", boldInHeadings: true, lists: "li-p", paragraphAttr: true, spacer: false },
  about: `## About Pebblestack

Pebblestack helps grocery and pharmacy chains order the right amount of stock for every store, every day. Our platform reads sales history, promotions, weather, local holidays and supplier lead times, and turns them into order proposals that store managers and central buyers can trust and adjust.

Around 60 retail chains in 11 European countries work with us, from a 40-store regional grocer in Galicia to a pharmacy group with 900 branches across Germany and Austria. We are about 130 people of more than 30 nationalities, based in Berlin-Kreuzberg and Madrid-Chamberí.

We work by three values: **clarity over cleverness** (a forecast nobody understands is a forecast nobody uses), **own the outcome** (our job is full shelves, not pretty dashboards), and **kind and direct** (we say what we think, and we say it with care).`,
  benefits: `## What we offer

- 30 days of paid vacation, plus local public holidays
- A personal learning budget of €1,500 per year and three learning days
- Hybrid work: two anchor days a week in the office, and up to four weeks a year working from anywhere in the EU
- Company pension contributions in Germany and a flexible compensation plan in Spain
- A public transport pass or a leased bike, your choice
- Free, confidential access to an independent counselling service for you and your family
- 100% salary for the first eight weeks of parental leave, for every parent

We believe diverse teams build better products. We welcome applications from people of all backgrounds, identities, ages and abilities, and we will gladly provide any accommodation you need during the hiring process.`,
  jobs: [
    {
      key: "analytics-engineer-madrid",
      title: "Analytics Engineer",
      department: "Data",
      team: "Analytics",
      location: "Madrid",
      address: madrid,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Spain", currency: "EUR", min: 55000, max: 68000 }] },
      body: `## Your mission

Every Monday morning, category managers at our customers open a Pebblestack dashboard and ask the same question: did last week's orders match what we actually sold? The answer depends on hundreds of dbt models that turn raw point-of-sale data, deliveries and forecast snapshots into numbers people can rely on. As our Analytics Engineer in Madrid, you will make those models faster, more trustworthy and easier to extend, and you'll build the Apache Superset dashboards that sit on top of them.

You will join the Analytics team: four analytics engineers and analysts split between Madrid and Berlin, working closely with our Customer Success managers and with Spanish and Portuguese retail customers.

## What you'll do

- Own a large part of our dbt project (around 400 models today), including tests, documentation and sensible naming
- Design and maintain Superset dashboards for forecast accuracy, out-of-stock rates and order fulfilment, for both internal teams and customers
- Write clear, efficient SQL against our PostgreSQL-based warehouse, and tune the queries that make dashboards slow on Monday mornings
- Work with data engineers on how new sources land, so models upstream don't break every time a customer changes its till system
- Run workshops in Spanish with customers' category and supply chain teams to understand what they need to see, and then build it
- Help define metric standards, so "availability" means the same thing in every report we produce

## What you bring

- Three or more years in analytics engineering, BI engineering or data analysis with a strong engineering habit
- Excellent SQL, and hands-on experience building and testing models in dbt
- Experience creating dashboards in Apache Superset or a similar open-source BI tool
- Familiarity with version control, code review and CI for analytics code
- **Fluent Spanish** and professional English; you'll use both every day

## Nice to have

- Experience with retail, grocery or supply chain data
- Some Python for data quality checks or small automations
- Portuguese, for our customers across the border

## Your team and way of working

You'll report to Lucía, our Head of Analytics, who is also based in Madrid. Our Madrid office is in Chamberí, near the Iglesia metro station; we meet there on Tuesdays and Thursdays. The salary range for this position is €55,000 to €68,000 gross per year.

## Our hiring process

1. A 30-minute call with our recruiter
2. A conversation with Lucía about your experience and what you're looking for
3. A practical session: we share a small dbt project with a few problems, and you walk us through how you'd improve it (no preparation needed)
4. Meeting two colleagues from Customer Success, in Spanish`,
    },
    {
      key: "customer-data-analyst-iberia",
      title: "Customer Data Analyst, Iberia",
      department: "Customer Success",
      team: "Iberia",
      location: "Madrid",
      address: madrid,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Spain", currency: "EUR", min: 45000, max: 55000 }] },
      body: `## Your mission

Our customers in Spain and Portugal include supermarket chains, a cooperative of independent grocers and two pharmacy groups. When they ask "why did store 214 run out of yoghurt again?", someone has to dig into the data and come back with an answer they can act on. That someone is you.

As Customer Data Analyst for Iberia, you sit inside our Customer Success team in Madrid and act as its analytical partner. You'll be close to customers, close to the data, and the person who connects the two.

## What you'll do

- Investigate customer questions about forecasts, orders and stock levels, using SQL against our warehouse and the dbt models our analytics engineers maintain
- Prepare monthly business reviews for each Iberian customer: forecast accuracy, availability, overstock and the actions we recommend
- Spot patterns across customers, such as a supplier whose deliveries are regularly late or a promotion type our models underestimate, and bring them to the product team
- Help onboard new customers by checking that their historical data is complete and makes sense before go-live
- Build small dbt models of your own when an analysis needs to be repeated, with help from the Analytics team
- Join customer meetings, in person and online, to present findings in Spanish

## What you bring

- Two or more years in a data analyst role, ideally facing customers or business stakeholders
- Strong SQL; you're comfortable joining large tables and checking your own results
- Some experience with dbt, or a clear interest in learning it properly
- **Fluent Spanish**, and good English for working with our Berlin colleagues
- A habit of explaining numbers simply and visually

## Nice to have

- **Portuguese**: a big plus, since a third of our Iberian customers are in Portugal
- A background in retail, consumer goods or logistics
- Basic Python or experience with Apache Superset

## What your first months look like

In your first month you'll shadow two Customer Success managers and learn our data model with an analytics engineer. By month three you'll run business reviews for your own set of customers. By month six we'd like you to have proposed at least one improvement to the product, based on what you found.

## Practical details

The role is based in our Madrid office, two days a week, with occasional travel to customers in Spain and Portugal (about two trips a month). The salary range is €45,000 to €55,000 gross per year. You'll report to Álvaro, Customer Success Lead for Iberia.`,
    },
    {
      key: "data-scientist-perishables",
      title: "Data Scientist, Fresh & Perishables",
      department: "Data",
      team: "Forecasting",
      location: "Berlin",
      address: berlin,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Germany", currency: "EUR", min: 70000, max: 85000 }] },
      body: `## Your mission

A punnet of strawberries has about three days to sell. A bag of mixed salad has four, a fresh sourdough loaf one, a pack of minced meat five. For these products, a forecast that is a little too high means trays of food going into the bin at closing time, written off and paid for by the retailer. A forecast that is a little too low means an empty shelf at 6pm and a customer who shops somewhere else next week. Both mistakes are expensive, and both happen every day in every store.

Our forecasting models work very well for long-life products such as pasta, shampoo or tinned tomatoes, where an extra case simply waits in the back room. Fresh food is a different problem. We are looking for a Data Scientist to lead our work on short-shelf-life categories: fruit and vegetables, bakery, chilled dairy, meat and fish, and ready meals. Your goal is simple to say and hard to achieve: help stores order what they will actually sell, so less food ends up thrown away and fewer shelves stand empty.

## The problem in more detail

- **Censored demand.** When a product sells out at 4pm, we never see how many people wanted it after 4pm. Our current models treat sales as demand, which pushes forecasts down for exactly the items that sell best
- **Shelf life and spoilage.** Our customers record markdowns and write-offs, but inconsistently. We want models that understand how many days each batch has left and what happens to the ones that don't sell
- **Daily and intraday patterns.** Bakery demand on a rainy Saturday is not demand on a sunny Saturday. Weather, local events and school holidays matter far more for fresh than for dry goods
- **Asymmetric costs.** For a €0.89 bread roll and a €12 pack of salmon, the right balance between running out and throwing away is very different. We want to optimise order quantities for the real cost of each outcome, not for forecast accuracy alone
- **Markdowns.** Many stores reduce prices in the evening. Modelling how markdowns move demand lets us recommend both how much to order and when to reduce

## What you'll do

- Design, build and evaluate probabilistic forecasting models for fresh categories, working in Python with our in-house forecasting library
- Translate forecasts into order recommendations using newsvendor-style optimisation, with service levels and spoilage costs per product
- Run pilots with two customers, a grocery chain in northern Germany and a supermarket group in Catalonia, measuring the effect on write-offs, availability and margin store by store
- Work with our data engineers to improve how we capture markdowns, expiry dates and write-off data from customers' systems
- Explain your models to store managers and buyers, who are rightly sceptical of anything that tells them to order less
- Share what you learn through internal write-ups and, where customers agree, conference talks

## What you bring

- Four or more years of experience in applied data science, with time series forecasting at the centre of it
- Strong Python and SQL; experience with libraries for probabilistic or quantile forecasting
- A solid grasp of statistics and of inventory concepts such as safety stock, service levels and lead times, or the willingness to learn them quickly
- Experience taking models from a notebook into production, together with engineers
- Clear written and spoken English

## Nice to have

- Experience in grocery, food service, fresh supply chain or another domain with perishable products
- Knowledge of demand censoring, survival models or inventory optimisation
- German or Spanish, for conversations with customers

## Your team

You'll join the Forecasting team: six data scientists and three ML engineers, led by Jonas. The team owns the models behind every order proposal Pebblestack produces, about 40 million a day. We work in two-week cycles, review each other's code and experiments, and spend one afternoon each month reading and discussing a paper.

## Practical details

The position is based in Berlin, with Tuesdays and Thursdays as our anchor days in the Kreuzberg office. The salary range is €70,000 to €85,000 gross per year. Our process: a recruiter call, a technical conversation with Jonas, a case study where we give you a sample of real (anonymised) bakery sales and talk through your approach, and a final round with two team members and our VP Product.`,
    },
    {
      key: "ae-dach",
      title: "Account Executive, DACH",
      department: "Sales",
      team: "New Business DACH",
      location: "Berlin",
      address: berlin,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: {
        tiers: [{ title: "Germany", currency: "EUR", min: 110000, max: 140000, ote: true }],
        commission: true,
      },
      body: `## Your mission

Germany, Austria and Switzerland are home to some of Europe's most demanding grocery and drugstore chains, and our largest growth market. We already work with eleven chains in the region. As Account Executive for DACH, you will win the next ones: retailers with 150 to 1,500 stores who are ready to replace spreadsheets and ageing in-house systems with forecasting they can trust.

## What you'll do

- Own the full sales cycle for enterprise prospects in DACH, from first meeting to signed contract, typically six to twelve months
- Build and maintain a pipeline of around 25 target accounts, working closely with our SDR and marketing teams
- Run discovery with supply chain directors, heads of replenishment, IT and finance, and map how decisions are really made
- Lead pilots together with our solutions consultants, defining success criteria with the customer up front
- Negotiate commercial terms and navigate procurement, works council questions and data protection reviews
- Forecast your pipeline honestly, and share what you learn from the market with product and leadership

## What you bring

- Five or more years of B2B software sales, with a track record of closing six-figure deals with enterprise customers
- Experience selling into retail, consumer goods or supply chain is a strong advantage
- A consultative style: you ask good questions and you're comfortable discussing stock levels, lead times and service levels with operations people
- **Native-level German** and professional English
- Willingness to travel within DACH about six days a month

## Nice to have

- Experience selling to pharmacy or drugstore chains
- A network among grocery retailers in Austria or Switzerland
- Knowledge of the German retail technology landscape and its long buying cycles

## Your team

You'll join our DACH sales team in Berlin: two Account Executives, a Mid-Market Account Executive based in Munich, two SDRs and a solutions consultant, led by our VP Sales, Katrin.

## Compensation and location

Your on-target earnings are €110,000 to €140,000, split 60/40 between base salary and uncapped commission, with accelerators above target. The role is hybrid, based in our Berlin office with two anchor days a week. Our process includes a recruiter call, an interview with Katrin, a mock discovery call with a member of our customer team playing a supply chain director, and a final conversation with our CEO.`,
    },
    {
      key: "ae-dach-mid-market",
      title: "Mid-Market Account Executive, DACH",
      department: "Sales",
      team: "Mid-Market",
      location: "Munich",
      address: { locality: "Munich", region: "Bavaria", country: "Germany" },
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: {
        tiers: [{ title: "Germany", currency: "EUR", min: 90000, max: 115000, ote: true }],
        commission: true,
      },
      body: `## Your mission

Not every retailer has a team of supply chain analysts. Many of the grocery chains, organic markets and pharmacy groups in southern Germany and Austria have between 20 and 150 stores, a lean head office and a buyer who still builds orders in spreadsheets on Sunday evenings. Pebblestack can give them back those evenings. We are hiring our first Mid-Market Account Executive based in Munich to bring our product to these customers.

This is a role for someone who likes shorter cycles, more deals, and talking to owners and managing directors directly.

## What you'll do

- Find and win new mid-market customers across Bavaria, Baden-Württemberg and Austria, with sales cycles of around two to four months
- Run compact, focused demos and a standard four-week pilot that shows customers their own data in Pebblestack
- Prospect actively yourself, by phone, email and at regional trade events, alongside leads from our marketing team
- Work with our onboarding team so new customers go live smoothly and stay
- Give product feedback on what smaller retailers need, which is often different from what our enterprise customers ask for
- Help us shape the mid-market playbook: pricing packages, demo scripts and qualification criteria

## What you bring

- Three or more years of B2B SaaS sales experience, ideally with deal sizes between €20,000 and €100,000 per year
- A strong record of hitting quota in a role with high deal volume
- Comfort talking to business owners about margins, stock and staff time in plain language
- **Fluent German** and good English
- A driving licence and willingness to visit customers regionally, around four days a month

## Nice to have

- Experience selling to retailers, wholesalers or food producers
- Familiarity with the Bavarian and Austrian retail scene
- Experience building a sales motion from scratch

## Working at Pebblestack in Munich

Our Munich presence is small: you'll work from a shared co-working space near Sendlinger Tor with a solutions consultant, and travel to Berlin once a month for team days. You'll report to Katrin, our VP Sales. On-target earnings are €90,000 to €115,000, with a 65/35 base-to-commission split, uncapped. Our interviews take about three weeks: a recruiter call, a conversation with Katrin, a short role-play demo, and a meeting with the founders.`,
    },
    {
      key: "senior-backend-kotlin",
      title: "Senior Backend Engineer (Kotlin)",
      department: "Engineering",
      team: "Replenishment Core",
      location: "Berlin",
      address: berlin,
      secondaryLocations: [
        { location: "Madrid", ...madrid },
        { location: "Warsaw", locality: "Warsaw", region: "Masovian Voivodeship", country: "Poland" },
      ],
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## Your mission

Every night, Pebblestack produces around 40 million order proposals: one for each product in each store, for each customer. Those proposals have to reach store tablets and suppliers' systems by 5am, whatever happened overnight. The services that generate, adjust and deliver them are written in Kotlin, and we are looking for a Senior Backend Engineer to help us run them more reliably and make them easier to change.

## What you'll do

- Design and build features in our replenishment services: order rounding to pack sizes, delivery schedules, supplier constraints, and store-level manual overrides
- Improve the nightly batch pipeline, which runs on Kubernetes with Kafka between services, so that it finishes earlier and recovers gracefully when a customer's data arrives late
- Work on the APIs that customers' ERP systems use to receive orders and send back confirmations
- Take part in architecture discussions, write short design documents, and review your colleagues' work
- Share an on-call rotation (one week in six) and make the alerts worth waking up for
- Mentor mid-level engineers and help shape our engineering practices

## What you bring

- Five or more years of backend development, with at least two in Kotlin or extensive Java experience and enthusiasm for Kotlin
- Solid experience with PostgreSQL, message queues or event streams, and containerised deployments
- A track record of building reliable systems with good tests, observability and clear failure modes
- Experience working with large data volumes in batch or streaming workloads
- Good English; our engineering team works in English across three cities

## Nice to have

- Experience with retail, logistics or supply chain systems
- Knowledge of Kotlin coroutines in production, or of the JVM's performance tuning
- Familiarity with integrating enterprise ERP systems

## Your team

The Replenishment Core team has seven engineers: three in Berlin, two in Madrid and two in Warsaw. We plan together every two weeks and meet in person twice a year. You can be based in any of the three cities; in Berlin and Madrid you'll join our offices on anchor days, and in Warsaw you'll use a co-working space we pay for.

## Compensation and process

The salary range is €80,000 to €100,000 gross per year, the same in all three locations. Our process: a recruiter call, a technical conversation about systems you've built, a pairing session on a realistic problem in Kotlin, and a final values interview with two people from outside engineering.`,
    },
    {
      key: "senior-product-manager",
      title: "Senior Product Manager, Replenishment",
      department: "Product",
      team: "Replenishment",
      location: "Berlin",
      address: berlin,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Germany", currency: "EUR", min: 90000, max: 110000 }] },
      body: `## Your mission

A forecast is only useful if it becomes a good order. Between the two sit pack sizes, delivery days, minimum order values, shelf capacity, promotions, and a store manager who knows that the school next door closes on Friday. Our Replenishment product turns forecasts into orders that respect all of this. As Senior Product Manager, you will decide where it goes next.

## What you'll do

- Own the strategy and roadmap for Replenishment, from order calculation to the store app where managers review and adjust proposals
- Spend real time with users: shadowing buyers at head office, standing next to store managers at 7am, and listening to what they override and why
- Work with a cross-functional team of six engineers, a designer and a data scientist to define problems clearly and ship solutions in small steps
- Use data on overrides, stock-outs and order accuracy to decide what to build, and to check whether it worked
- Balance requests from large customers with what is right for the product as a whole, and explain those decisions openly
- Work with Sales and Customer Success on launches, pricing questions and customer communication

## What you bring

- Five or more years of product management experience, including B2B software used daily by operational teams
- A structured approach to discovery and prioritisation, and the ability to write a clear problem statement
- Comfort with data: you can write basic SQL or work closely with analysts to get answers yourself
- Experience working with technically complex products and talking credibly with engineers about trade-offs
- Excellent English; German or Spanish is a plus for customer visits

## Nice to have

- Experience in retail, supply chain, logistics or inventory planning
- Background in operations, consulting or engineering before product
- Experience with mobile or tablet products used in the field

## What success looks like after a year

Store managers override fewer proposals because they trust them more. A new customer goes live without a custom feature request for their delivery schedule. And your team can explain, without notes, why the last three things they built mattered.

## Practical details

The role is based in Berlin, with two anchor days a week in Kreuzberg and regular customer visits across Europe. The salary range is €90,000 to €110,000 gross per year. You will report to Anna, our VP Product.`,
    },
    {
      key: "customer-success-benelux",
      title: "Customer Success Manager, Benelux",
      department: "Customer Success",
      team: "Benelux",
      location: "Remote - Netherlands",
      address: { country: "Netherlands" },
      isRemote: true,
      workplaceType: "Remote",
      body: `## Your mission

We work with six retail chains in the Netherlands and Belgium today, including a Dutch organic supermarket chain and a Flemish pharmacy cooperative, and we expect to double that in the next eighteen months. As our first Customer Success Manager dedicated to Benelux, you'll make sure these customers get real value from Pebblestack, renew with confidence and tell their peers about us.

## What you'll do

- Be the main contact for a portfolio of Benelux customers, from head office supply chain teams to regional store managers
- Lead onboarding together with our implementation team, so new customers move from first data upload to live ordering in under twelve weeks
- Hold quarterly business reviews with clear numbers on availability, forecast accuracy and time saved, and agree next steps
- Notice early when adoption drops, for instance when stores start overriding proposals more often, and work with the customer to fix the cause
- Identify opportunities to expand, such as new categories, new store formats or additional countries
- Bring customer feedback to Product in a structured way, with examples and evidence

## What you bring

- Three or more years in customer success, account management or consulting with B2B customers
- Experience with data-driven products; you're comfortable reading a dashboard and asking why a number moved
- **Fluent Dutch** and professional English
- Strong organisational skills, and the ability to manage several stakeholders at once
- A home base in the Netherlands and willingness to travel to customers in the Netherlands and Belgium, about four days a month, and to Berlin once a quarter

## Nice to have

- A background in retail operations, supply chain or category management
- French, for customers in Wallonia and Brussels
- Experience in a fast-growing software company where you helped build processes

## How we work together

You'll work fully remotely from the Netherlands, as part of our Customer Success team of twelve, and report to Sanne, our Director of Customer Success, who is Dutch herself and splits her time between Utrecht and Berlin. The salary range is €60,000 to €70,000 gross per year, plus an annual bonus tied to retention. We provide a home office set-up budget and cover travel costs.`,
    },
    {
      key: "werkstudent-marketing",
      title: "Werkstudent Marketing (20h)",
      department: "Marketing",
      team: "Brand & Content",
      employmentType: "PartTime",
      location: "Berlin",
      address: berlin,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Werkstudent", currency: "EUR", min: 15, max: 15, interval: "1 HOUR" }] },
      body: `## Your mission

Help our three-person marketing team tell retailers what Pebblestack does, clearly and in more than one language. You'll write and schedule posts for our professional networks, prepare the monthly newsletter, update customer stories on our website, and help organise our stand at two retail trade fairs in spring.

## What you bring

- Enrolment at a German university for the whole contract period
- Very good English; German or Spanish is a plus
- A good eye for layout and some experience with design or video tools
- Curiosity about how supermarkets actually work

## The details

20 hours a week, flexible around your lectures, with one anchor day in our Kreuzberg office. We pay €15 per hour, for a minimum of twelve months.`,
    },
    {
      key: "people-culture",
      title: "People & Culture Manager",
      department: "People",
      team: "People & Culture",
      location: "Berlin",
      address: berlin,
      isRemote: null,
      workplaceType: null,
      body: `## Your mission

We have grown from 60 to 130 people in two years, across two offices, three legal entities and a handful of remote colleagues in other countries. Our people processes grew with us, but mostly by improvisation. As People & Culture Manager, you'll turn what works into a clear, fair and well-documented foundation, and make sure Pebblestack stays a place where people do the best work of their careers.

## What you'll do

- Own the employee lifecycle in Germany and Spain, from onboarding to offboarding, with our external payroll and legal partners
- Redesign our performance and development cycle, which today consists of a template nobody likes
- Build and maintain a transparent salary framework, working with leadership on levels and bands
- Support managers on difficult conversations, team changes and employee relations questions
- Run our engagement survey twice a year and turn the results into actions people can see
- Keep our policies compliant with German and Spanish employment law, and work with our works council representatives in Berlin
- Shape our culture initiatives: team events, our values in practice, and a better experience for remote colleagues

## What you bring

- Four or more years of experience in HR or People roles, ideally in a growing tech company
- Solid knowledge of German employment law; experience with Spain or with multi-country set-ups is a strong plus
- Experience designing performance, compensation or career frameworks
- Confidence advising senior leaders, and a calm, trustworthy manner
- Fluent English; German is required, and Spanish is welcome

## Nice to have

- Experience working with a works council
- Familiarity with people analytics and HR systems

## Your first 90 days

You'll start by meeting every manager and a cross-section of the team in both offices. By the end of your first month we'd like a short written view of what our people processes get right and wrong. By day 90, the new performance cycle should be designed, agreed with leadership and ready to pilot with two teams.

## About the team

You'll join a People team of four (two recruiters and a People Operations specialist) and report to our COO, Marta. You'll work from our Berlin office for much of the week, with regular visits to Madrid. We'll share our salary range in the first call.`,
    },
    {
      key: "fpa-analyst",
      title: "FP&A Analyst",
      department: "Finance",
      team: "FP&A",
      location: "Berlin",
      address: berlin,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## Your mission

Pebblestack is growing, profitable in some months and investing in others, and preparing for its next funding round. Our leadership team needs to understand, with confidence, what happens to cash and margin when we hire ten engineers, sign a large customer or open a new market. As FP&A Analyst, you'll build the models and reports that answer those questions.

## What you'll do

- Own our monthly management reporting: revenue, ARR, gross margin, headcount and cash, with commentary on what changed and why
- Maintain the three-statement financial model and the annual budget, together with our Head of Finance
- Build bottom-up forecasts for revenue (by customer and contract), personnel costs and cloud infrastructure spend
- Partner with department leads on their budgets and track spend against plan each month
- Analyse unit economics: customer acquisition cost, payback period, net revenue retention and cost to serve per store
- Prepare materials for board meetings and investor due diligence

## What you bring

- Two to four years of experience in FP&A, corporate finance, investment banking or consulting
- Strong financial modelling skills in spreadsheets, and an understanding of SaaS metrics
- Working knowledge of SQL, or the motivation to learn it so you can pull data yourself
- A structured approach and attention to detail, with the ability to explain numbers to non-finance colleagues
- Excellent English; German is helpful but not required

## Nice to have

- Experience at a venture-backed software company
- Familiarity with multi-currency and multi-entity consolidation (we have entities in Germany and Spain)
- Experience with a planning tool beyond spreadsheets, or with building a reporting pipeline from the accounting system

## A typical month

The first week is close and reporting: you reconcile actuals with our accountant, update the forecast and write the management summary. The middle weeks are for analysis, usually one bigger question from the founders, such as whether a cheaper tier for small pharmacies would pay for itself. The last week is planning: budget check-ins with department leads and preparing for the next board pack.

## About the team

Finance at Pebblestack is three people: our Head of Finance, Daniel, an accountant in Madrid, and you. That means wide exposure and a direct line to our founders. The role is hybrid, based in Berlin with two anchor days a week. Our interviews include a short case study with real-looking (but invented) numbers.`,
    },
  ],
};
