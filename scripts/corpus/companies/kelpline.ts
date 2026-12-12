// Kelpline: invented. Fuel and emissions measurement for cargo ships, Rotterdam.
import type { CompanySpec } from "../types";

const ROTTERDAM = { locality: "Rotterdam", region: "South Holland", country: "Netherlands" };
const EU = { country: "European Union" };

export const kelpline: CompanySpec = {
  slug: "kelpline",
  urlSegment: "kelpline",
  style: { headings: "h3", boldInHeadings: true, lists: "li-p", paragraphAttr: false, spacer: false },
  about: `## About Kelpline

Kelpline measures how much fuel a cargo ship burns, and therefore how much CO2, methane and nitrous oxide it emits, per voyage, per day and per nautical mile. We combine onboard sensors (shaft power meters, Coriolis mass flow meters on the fuel lines, draught gauges) with satellite vessel tracking and weather hindcasts, and we publish the uncertainty next to every number.

Shipowners and charterers use our data to surrender allowances under the EU ETS, to file FuelEU Maritime reports and to settle charter-party performance claims. Today that covers 410 vessels: bulk carriers, product tankers and container feeders, most of them trading in or out of European ports.

The company was started in 2019 by two naval architects and a data engineer. We are about 70 people from 14 countries, most of us in an old harbour warehouse in the Merwe-Vierhavens area of Rotterdam. We are funded by revenue and one round of investment, and we prefer measured growth to fast growth.`,
  benefits: `## Terms and benefits

- 27 holiday days on a 40-hour week, plus Dutch public holidays, and 8% holiday allowance paid in May
- Pension through a sector fund; Kelpline pays two thirds of the premium
- Learning budget of EUR 1,200 per year, and conference time that does not come out of your holidays
- Laptop and peripherals of your choice; for remote colleagues EUR 40 per month towards internet
- Travel costs for the office reimbursed in full; for those abroad, four paid trips to Rotterdam per year
- Help with the 30% ruling and relocation if you move to the Netherlands
- At least once a year, a day on board one of the ships we measure

Kelpline hires on skill and evidence. We welcome applicants regardless of gender, origin, age, disability or belief, and we adjust the interview process when you ask.`,
  jobs: [
    {
      key: "senior-platform-engineer",
      title: "Senior Platform Engineer",
      department: "Engineering",
      team: "Platform",
      location: "Remote - European Union",
      address: EU,
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "EU", currency: "EUR", min: 115000, max: 140000 }] },
      body: `## The position

Every ship we measure carries a small ARM box in the engine control room. It reads about 40 signals at 1 Hz, buffers them on a 64 GB SSD and sends them ashore over whatever link the ship has that day: a VSAT connection shared with the crew's video calls, an L-band fallback at 2 kbit/s, or nothing at all for eleven days in the middle of the Pacific. Ashore, those readings become verified fuel figures that an accredited verifier will sign off and that a shipowner will pay real allowances against.

We are seeking a senior platform engineer to own the path between those two points. The platform team is three engineers today; you would be the fourth and the most senior. You report to Floor, our Head of Engineering. The role is remote within the European Union, and we ask that you live between UTC+0 and UTC+3 so the team overlaps for at least five hours a day.

## What the work looks like

- The onboard agent and its update channel
  - A Go service of roughly 9,000 lines, running on a minimal Linux image we build ourselves
  - Updates go out to ships in staged rings, and an update that bricks a box costs us a technician on a flight to Singapore. You will make that less likely
- The ingestion pipeline ashore
  - Kafka topics per vessel, a deduplication step for data that arrives twice after a reconnect, and a backfill path for data that arrives three weeks late
  - About 2.1 billion sensor readings per month today, growing with each fleet we sign
- Storage and reproducibility
  - PostgreSQL with TimescaleDB for the time series, object storage for raw files
  - Under the EU MRV regulation, emissions data must be kept and explainable for years. If a verifier asks in 2031 why a voyage in March 2026 burned 412.6 tonnes of VLSFO, we must be able to rerun that exact calculation with that exact code and input
- Infrastructure
  - Kubernetes on a European cloud provider, managed with OpenTofu and Argo CD
  - Prometheus and Grafana for metrics, with alerts that wake people only when it matters

## What we expect

- At least six years building and running production systems, of which several on Kubernetes
- Fluency in Go or another typed systems language; you can read Python, because the data team writes it
- Experience with event streaming at volume: partitioning, consumer lag, exactly-once claims and why to distrust them
- You have operated PostgreSQL under load and know what VACUUM does and when it does not
- A habit of writing short design notes before building, and of reviewing other people's carefully
- Interest in embedded or edge systems. You do not need to have built one, but you should want to

## Good to have

- Experience with intermittent or high-latency networks: telemetry from vehicles, aircraft, remote sites
- Knowledge of time-series databases beyond the one we use
- Prior work in a regulated domain where data had to survive an audit

## The first six months

In the first month you ship a small change to the onboard agent and follow it through the update rings to a real ship. By month three you have written the design for replacing our home-grown backfill path, which today needs a person to restart it by hand roughly twice a week. By month six that replacement runs, and the platform team has a capacity plan for 1,000 vessels that the founders can put in front of the board.

## How we work

We deploy the ashore platform several times a day and the onboard agent about once a month. On-call is a weekly rotation across six engineers, compensated at EUR 250 per week, and the last quarter had four pages outside office hours. You travel to Rotterdam four times a year for planning; once a year that includes a visit to a vessel in port, which most people find the best day of the year.

The interview has four steps over about three weeks: a call with Floor, a system design session on a problem from our backlog, a code review exercise of 60 minutes, and a conversation with two engineers and one of the founders.`,
    },
    {
      key: "ml-engineer-fuel",
      title: "Machine Learning Engineer, Fuel Models",
      department: "Data",
      team: "Fuel Models",
      location: "Rotterdam",
      address: ROTTERDAM,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## Context

About 60% of the ships we cover have a fuel flow meter. For the other 40% we estimate fuel consumption from what we can observe: speed over ground from satellite tracking, draught, wind and wave hindcasts, the ship's sea trial curves, and noon reports typed by the chief engineer. Our current estimate for those ships has a median absolute error of 5.8% per voyage. Customers can live with that; verifiers and charterers increasingly cannot.

## The role

You join the Fuel Models team (two data scientists, one naval architect) to bring that error down and keep it honest. You work from our Rotterdam office two or three days a week.

- Modelling
  - Combine a physical resistance model (Holtrop-Mennen style, plus added resistance in waves) with learned corrections per vessel class
  - Model hull and propeller fouling as a slow drift, so a ship's estimate does not degrade silently between dry-dockings
- Transfer between ships
  - Train on the vessels with flow meters, apply to their sister ships without them, and quantify how much accuracy the transfer costs
- Production
  - Package models so they run in the nightly batch for 410 ships and can be reproduced exactly a year later
  - Report calibrated uncertainty intervals, not only point estimates

## You bring

- Three or more years training and shipping machine learning models that others relied on
- Strong Python, with PyTorch or LightGBM, and enough SQL to get your own data
- Comfort with physics: you can derive why fuel burn scales roughly with the cube of speed, and you know where that rule breaks
- Care about validation design. A random train-test split on time series from the same ship tells you very little, and you know why

## Not required

Maritime experience. Our naval architect will teach you what a trim optimisation is and why a ship in ballast behaves differently. What we cannot teach quickly is rigour.

## Process

A first call with Annelies, who leads the team; a two-hour working session on an anonymised dataset from three sister ships; and a final conversation with the founders. We reply to every application within ten working days.`,
    },
    {
      key: "hydroacoustics-data-scientist",
      title: "Data Scientist, Hydroacoustics",
      department: "Data",
      team: "Acoustics",
      location: "Rotterdam",
      address: ROTTERDAM,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Netherlands", currency: "EUR", min: 70000, max: 85000 }] },
      body: `## Why this role exists

A loaded bulk carrier at 14 knots radiates a great deal of sound into the water, most of it between 10 Hz and 1 kHz, most of it from propeller cavitation. Sound travels about four and a half times faster in seawater than in air and loses far less energy over distance, so a single ship can raise the background level across tens of kilometres. That frequency band is the same one many species in the sea rely on to find food, to navigate and to keep in contact with each other and with their young. In a busy shipping lane, their calls can be masked for most of the day.

The fix is not mysterious. Slowing a ship by 10 to 15% often moves it below its cavitation inception speed and cuts the radiated source level by several decibels, and it saves fuel at the same time. Routing a few nautical miles around a known feeding or breeding ground helps further. What is missing is a credible, per-ship estimate of the sound each vessel makes, and evidence that a given slowdown actually works. That is where Kelpline comes in: we already know each ship's speed, draught, shaft RPM and propeller geometry, minute by minute.

## The position

We are starting a small hydroacoustics effort, funded in part by an EU research grant and in part by two charterers who want to show their cargo owners measurable results. You would be the first full-time data scientist on it, working with Matthijs, a naval architect who specialised in propeller design, and an external partner institute that maintains hydrophone moorings near two busy straits. The role is in Rotterdam, hybrid, with two office days a week.

## What you will do

- Build a source-level model for underwater radiated sound per vessel
  - Inputs: propeller diameter and blade count, shaft RPM, speed through water, draught and trim, hull form class
  - Ground truth: hydrophone recordings matched to individual ship passages using our vessel tracking, roughly 18,000 passages so far
  - Output: a spectrum per one-third octave band with an uncertainty, not one number
- Estimate the cavitation inception speed per ship, so operators know the speed below which the loudest component largely disappears
- Run a propagation model to turn source levels into received levels across a sea area, under realistic temperature and salinity profiles
- Work with the product team on recommendations a master can follow
  - Speed advice for specific zones and seasons, such as the Strait of Gibraltar and the Hellenic Trench
  - Small route deviations, with the extra fuel and time they cost shown honestly next to the acoustic benefit
- Help write up the results for a peer-reviewed journal; the grant requires publication, and so do we

## What we look for

- An MSc or PhD in acoustics, ocean engineering, physics, geophysics or a related quantitative field
- Experience with signal processing on real recordings: spectral estimation, calibration, dealing with flow noise and self-noise from the mooring
- Solid Python (NumPy, SciPy, xarray) and the patience to clean messy field data
- Familiarity with underwater propagation models (for example parabolic equation or ray tracing methods) is a strong plus
- You can explain to a ship operator, in plain terms and in under five minutes, what a 6 dB reduction means and what it does not mean

## Why at a fuel measurement company

An acoustics group at a university can record ships. It usually cannot tell you what each ship was doing at the moment it passed: its shaft speed, its draught, whether it had just changed course. We can, for hundreds of vessels, and our customers are the operators who would have to change their behaviour. That combination is rare, and it means a good model here can change how ships are actually sailed within a year or two, not only in a report.

## Practical

Fixed-term contract for one year first, converted to permanent if the programme continues, which we expect. Occasional travel to the partner institute and, once or twice a year, a few days at sea on a research vessel when the moorings are serviced.`,
    },
    {
      key: "data-engineer-ais",
      title: "Data Engineer, Vessel Tracking",
      department: "Data",
      team: "Vessel Tracking",
      location: "Remote - European Union",
      address: EU,
      isRemote: true,
      workplaceType: "Remote",
      body: `## The data

Every merchant ship above 300 gross tonnes broadcasts its position, course and speed over AIS, every few seconds when under way. We buy these messages from two satellite providers and one terrestrial network and receive about 90 million position reports per day. In theory, that gives us a complete track for every vessel we measure. In practice:

- Satellite coverage has gaps of up to several hours over busy areas, where receivers saturate
- The same message arrives three times from three sources, with slightly different timestamps
- Some ships transmit the wrong identity number for months after a change of flag; a few transmit deliberately false positions
- Static data such as draught is typed in by the crew and updated irregularly, if at all

The fuel models downstream of you assume a clean, gap-aware track per voyage. Your job is to make that assumption true, and to say explicitly where it is not.

## What you will own

- The ingestion of the three feeds into Kafka, and the merge into one deduplicated stream per vessel
- Voyage segmentation: port calls, anchorage periods, ship-to-ship transfers, with test cases from real edge cases
- Identity resolution between MMSI, IMO number and vessel name across renames and re-flagging
- Data quality checks that alert when a provider degrades, before a customer's monthly report is wrong
- Storage in Parquet on object storage, queried with DuckDB and Spark, transformed with dbt

## What you bring

- Three or more years as a data engineer on pipelines that ran in production every day
- Strong Python and SQL; experience with Kafka or a comparable streaming system
- Some feeling for geospatial data: projections, great-circle distance, why a naive bounding box around the antimeridian fails
- The discipline to write tests for data, not only for code

You will be one of four in the team, remote within the EU, with quarterly visits to Rotterdam. We meet on video daily at 10:00 CET for fifteen minutes and otherwise write things down. The interview is a call, a take-home exercise on a day of real, anonymised AIS data (about three hours, paid at EUR 200), and a final conversation with the team.`,
    },
    {
      key: "marine-engineer",
      title: "Marine Engineer, Customer Solutions",
      department: "Field Engineering",
      team: "Installations",
      location: "Rotterdam",
      address: ROTTERDAM,
      secondaryLocations: [
        { location: "Singapore", country: "Singapore" },
        { location: "Athens", locality: "Athens", region: "Attica", country: "Greece" },
        { location: "Hamburg", locality: "Hamburg", region: "Hamburg", country: "Germany" },
      ],
      isRemote: false,
      workplaceType: "OnSite",
      body: `## The job

Before Kelpline can measure a ship, someone has to go on board and fit the sensors. That person also explains to a sceptical chief engineer why a new box is appearing in his engine control room, finds out that the drawings from 2011 do not match the piping, and gets everything commissioned before the ship sails, which is often 18 hours after arrival.

We are hiring marine engineers for that work. You can be based in Rotterdam, Singapore, Athens or Hamburg; each base has two to four colleagues and a small stock of hardware.

## A typical installation

- Before the port call
  - Review the vessel's general arrangement and fuel system drawings, and plan the sensor positions with our engineering team
  - Coordinate with the ship's manager, the agent and, if needed, a local yard for hot work permits
- On board
  - Install or connect the shaft power meter, the mass flow meters on the main engine and generator supply lines, and the onboard data box
  - Wire into the existing alarm and monitoring system where the ship allows it, read-only
  - Commission, check the signals against the engine's own readings, and brief the engineers on watch
- After sailing
  - Follow the first week of data remotely and fix what can be fixed from ashore
  - Write a short installation report that our support team can rely on two years later

## What we ask

- A Certificate of Competency as engineer officer (STCW III/2 or III/3), or a degree in marine engineering with at least three years at sea or in a yard
- Practical skill with marine electrical systems, 24 V DC and 440 V AC, and with flow and pressure instrumentation
- Valid STCW basic safety training and a seafarer's medical, or willingness to obtain them before starting
- English at working level; Greek, German, Mandarin or Tagalog is a clear advantage at the matching base
- Willingness to travel 40 to 60% of the time, often at short notice, since ships do not keep schedules

## What we offer

A permanent contract with a travel allowance per day abroad, business class on flights over eight hours, and a company that treats an installation day as engineering work, not as a sales visit. Salary depends on base and experience and is discussed in the first call.`,
    },
    {
      key: "account-executive-greece",
      title: "Account Executive, Shipowners (Greece)",
      department: "Commercial",
      team: "Shipowners",
      location: "Athens, Greece",
      address: { locality: "Athens", region: "Attica", country: "Greece" },
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: {
        tiers: [{ title: "Greece", currency: "EUR", min: 90000, max: 120000, ote: true }],
        commission: true,
      },
      body: `## Situation

Greek owners control roughly a fifth of the world's merchant fleet by tonnage, much of it in family companies with 10 to 40 bulk carriers or tankers, managed from offices along the coast between Piraeus and Glyfada. Since January 2026, 100% of their emissions on voyages to and from European ports fall under the EU ETS, and FuelEU Maritime penalties apply to every ship above 5,000 gross tonnes that calls in the EU. Most of these companies now need measured, verifiable fuel data. Many still work with noon reports and a spreadsheet.

Kelpline has 38 Greek-managed vessels under contract today, through four owners. We want to reach 150 by the end of 2027.

## The role

You are our first salesperson based in Greece. You work from a shared office in Piraeus two days a week and the rest from home or, more often, from customers' offices. You report to Jeroen, our commercial director in Rotterdam, and work closely with our marine engineer based in Athens.

- Build and manage a pipeline of owners and ship managers, from first meeting to signed fleet contract
- Run commercial conversations with technical directors, superintendents and, at the end, the family members who decide
- Structure offers: pilot on two or three vessels, then fleet rollout over 12 to 18 months
- Bring back what you hear. If a superintendent tells you our reports are useless for his charter-party claims, our product team needs to know that week

## What you bring

- Native or fluent Greek and good English
- At least five years selling to shipowners or ship managers: equipment, software, class services, bunkers, insurance
- A network in the Greek dry bulk or tanker community that you have built yourself
- Enough technical understanding to discuss fuel consumption curves and emissions factors without bluffing

## Compensation

On-target earnings of EUR 90,000 to 120,000, of which about 60% is base salary and 40% commission on first-year contract value, uncapped. Commission is paid quarterly. A company car or a mobility budget of the same value, your choice, and travel to Rotterdam for a week of product training in your first month.`,
    },
    {
      key: "regulatory-analyst",
      title: "Regulatory Analyst, EU ETS & FuelEU",
      department: "Regulatory Affairs",
      team: "Policy",
      location: "Brussels",
      address: { locality: "Brussels", region: "Brussels-Capital", country: "Belgium" },
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## Background

Our customers buy measurement because regulation requires it. That regulation changes often. In the last three years, shipping entered the EU ETS with a phase-in from 40% to 100% of verified emissions; methane and nitrous oxide came into scope; FuelEU Maritime started with a 2% reduction in greenhouse gas intensity, rising to 6% in 2030 and 80% in 2050; and at IMO level a global fuel standard is being negotiated. Each of these has implementing acts, guidance documents and verifier interpretations that decide what our data must look like.

We need one person in Brussels whose job is to know this in detail before our customers ask.

## Responsibilities

- Follow the legislative and implementing work at the Commission, the Parliament and IMO, and write short internal briefings, typically two pages, on what each change means for our product
- Translate rules into requirements: which emission factors, which rounding, which fuel types, which voyages count as partially in scope
- Support customers and their verifiers on monitoring plans and on questions about FuelEU pooling and banking
- Respond to public consultations on our behalf, in coordination with the founders
- Maintain our regulatory reference: a versioned set of rules that the engineering team implements and tests against

## Profile

- A master's degree in law, environmental policy, economics or engineering
- Two to five years of work on EU climate or energy regulation, in a consultancy, an association, a verifier or a company
- Precise written English; French or Dutch is useful in Brussels
- You read an annex to a delegated regulation with the same care as the main text, and you notice when the two disagree
- Comfort with numbers: you will check our calculations, not only our wording

## Arrangement

You will be the only Kelpline employee in Brussels at first, so you need to be comfortable working independently and building your own contacts with the Commission services, industry associations and NGOs that follow shipping. Hybrid, from a shared office near Schuman, three days a week. Monthly visit to Rotterdam. Permanent contract under Belgian employment terms.`,
    },
    {
      key: "working-student",
      title: "Working Student, Data Operations (20h/week)",
      department: "Data",
      team: "Data Operations",
      employmentType: "PartTime",
      location: "Rotterdam",
      address: ROTTERDAM,
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Netherlands", currency: "EUR", min: 17, max: 19, interval: "1 HOUR" }] },
      body: `## What you do

Every day, chief engineers send us noon reports: fuel consumed, distance run, remaining on board. Our sensors measure the same things. Usually the two agree within 2%. When they do not, someone needs to find out why: a meter drifting, a tank sounding misread, a report sent with the wrong day. That is your work, 20 hours a week in our Rotterdam office, alongside two data operations analysts.

- Review flagged discrepancies and classify them
- Contact ship managers by email to ask for corrections, politely and in clear English
- Keep the vessel register up to date: names, flags, managers, sensor configurations

## Who we look for

You are enrolled at a Dutch university or hogeschool, in any technical or maritime programme, and allowed to work 20 hours a week. Dutch is not required. You like careful work and can explain a finding in a few sentences. The contract runs for at least six months, with flexible hours around exams.`,
    },
    {
      key: "office-manager",
      title: "Office Manager",
      department: "G&A",
      team: "Office",
      location: "Rotterdam",
      address: ROTTERDAM,
      isRemote: null,
      workplaceType: null,
      body: `## The role

Our Rotterdam office is a converted harbour warehouse with 55 desks, a workshop where we test sensor kits, and a kitchen that seats everyone on Thursdays. We need someone to keep it working, and to make the 15 colleagues who visit from abroad each quarter feel expected.

- Facilities: suppliers, cleaning, maintenance, the workshop's safety inspection, keys and access
- Travel and visits: flights and hotels for field engineers, who often leave at a day's notice
- Onboarding: desk, laptop and a proper first day for every new hire
- Events: the quarterly all-hands and one summer outing for about 80 people

## You

Several years in office or facilities management, fluent Dutch and English, and calm under small emergencies. Four days a week, 32 hours, also possible.`,
    },
    {
      key: "engineering-manager",
      title: "Engineering Manager, Data Platform",
      department: "Engineering",
      team: "Data Platform",
      location: "Remote - European Union",
      address: EU,
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "EU", currency: "EUR", min: 110000, max: 130000 }] },
      body: `## The team

Data Platform is six engineers spread over five countries. They own everything between raw data and the numbers a customer sees: the vessel tracking pipeline, the weather data, the calculation engine that turns sensor readings into per-voyage emissions, and the reporting that verifiers sign. The team is good. It is also stretched, has had two managers in two years, and needs someone who will stay.

## Your responsibilities

- People
  - Weekly one-to-ones, honest feedback, growth plans that people actually follow
  - Hiring: we expect to add two engineers in 2027
- Delivery
  - Plan with product and the fuel models team in quarterly cycles, and protect the team from mid-quarter surprises
  - Keep the reporting deadlines: annual emissions reports for every customer are due at the end of March, and nothing slips that month
- Technical direction
  - You do not need to write production code, but you review designs and occasionally pair
  - Reduce the cost of the nightly batch, which has doubled in a year

## Requirements

- At least two years managing engineers, and before that several years as an engineer on data-intensive systems
- Experience leading a remote team across time zones
- Clear writing; much of the team's coordination happens in documents
- An interest in shipping or climate regulation helps, but it can be learned

## What success looks like after a year

- Nobody has left the team for reasons you could have influenced, and the two new engineers are productive
- The March reporting cycle ran without weekend work
- The nightly batch costs less per vessel than it did when you started, measured in euros, not estimated
- The team's roadmap for 2028 is one the engineers wrote with you, not one handed to them

## Interview

Four conversations: with Floor; with two engineers from the team, who will ask how you handled a specific conflict; with our product lead; and with one of the founders. No coding test. We may ask you to review a real design document from last year and tell us what you would have asked its author.

Remote within the European Union, with visits to Rotterdam once a quarter. Reports to Floor, Head of Engineering.`,
    },
  ],
};
