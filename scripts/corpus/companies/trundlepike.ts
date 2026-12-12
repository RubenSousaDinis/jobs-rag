// Trundle & Pike: invented. Last-mile delivery for independent shops, by cargo bike and small
// electric van, from neighbourhood hubs in US and UK cities. The corpus's near-duplicate case:
// 30 ads, most of them multi-location copies of the same text.
import type { CompanySpec, JobCopy } from "../types";

const US = "United States";
const UK = "United Kingdom";

// The driver ads publish no pay at all, as many high-volume boards don't: the local hub manager
// quotes it on the first call. Their text names no figure either.
const driverCopy = (city: string, location: string, region: string, locality = city): JobCopy => ({
  key: `delivery-driver-${city.toLowerCase().replace(/[^a-z]+/g, "-")}`,
  location,
  address: { locality, region, country: US },
});

const shiftLeadCopy = (city: string, region = "England"): JobCopy => ({
  key: `hub-shift-lead-${city.toLowerCase()}`,
  location: city,
  address: { locality: city, region, country: UK },
  compensation: { tiers: [{ title: "Hourly", currency: "GBP", min: 13.5, max: 15, interval: "1 HOUR" }] },
});

export const trundlepike: CompanySpec = {
  slug: "trundlepike",
  urlSegment: "trundlepike",
  style: { headings: "bold", boldInHeadings: false, lists: "typed", paragraphAttr: false, spacer: false },
  about: `## About Trundle & Pike

We deliver for the shops on your street. Bookshops, bakeries, florists, bike shops, the deli that has been there forty years. They sell online. We pick it up, pack it if needed, and get it to their customer the same day, by cargo bike or small electric van.

We run about 40 neighbourhood hubs across US and UK cities. A hub is a ground-floor unit a few blocks from the shops it serves: racks, chargers, a workbench and a kettle. Most of our deliveries travel less than three miles.

We started with two bikes and a borrowed garage in Brooklyn in 2020. Today we're around 1,400 people, most of them on the road or in a hub, and we're hiring in every city we work in.`,
  benefits: `## The basics, wherever you work

- Hourly pay goes out weekly, every Friday
- Paid time off from your first week, and more of it the longer you stay
- Free kit: waterproofs, gloves, helmet, lights, and a yearly boot allowance
- Health cover for US staff working 25+ hours a week; a dental and optical cash plan in the UK
- Free cargo bike training, and paid time to get a van licence if you want one
- 30% off at the shops we deliver for (they asked us to mention it)

Trundle & Pike is an equal opportunity employer. If you need any adjustment to apply or interview, tell us and we'll sort it.`,
  jobs: [
    {
      key: "delivery-driver",
      title: "Delivery Driver (Cargo Bike & Van)",
      department: "Operations",
      team: "Delivery",
      location: "Brooklyn, NY",
      address: { locality: "Brooklyn", region: "New York", country: US },
      isRemote: null,
      workplaceType: null,
      body: `## The job

You take orders from local shops to their customers. Most days that means a cargo bike. On wet days, or when the load is heavy, it means one of our small electric vans. A normal shift is 25 to 40 drops, all within a few miles of your hub.

## What a shift looks like

- Clock in at the hub, check your bike or van, and load up in route order
- Follow the route the app gives you. It's usually right. When it isn't, tell your shift lead
- Hand parcels over in person, or leave them somewhere safe and take a photo
- Collect returns from shops on your way back
- Plug in, swap batteries onto charge, clock out

## You'll need

- To be 18 or over, with the right to work in the US
- To be confident riding a bike in traffic. We teach you the cargo bike part
- A valid driver's license if you want van shifts (bike-only is fine too)
- To lift 40 lb now and then, safely
- A smartphone that can run our driver app

## Hours

Shifts are 4, 6 or 8 hours long, between 7am and 9pm, seven days a week. Pick at least three shifts a week. Anything over 40 hours is paid at time and a half.

## How to apply

Apply here. We call you within three days. You do a paid one-hour ride-along with one of our drivers, and if it goes well you can start the week after.`,
      copies: [
        driverCopy("Queens", "Queens, NY", "New York"),
        driverCopy("Jersey City", "Jersey City, NJ", "New Jersey"),
        driverCopy("Philadelphia", "Philadelphia, PA", "Pennsylvania"),
        driverCopy("Boston", "Boston, MA", "Massachusetts"),
        driverCopy("Chicago", "Chicago, IL", "Illinois"),
        driverCopy("Austin", "Austin, TX", "Texas"),
        driverCopy("Denver", "Denver, CO", "Colorado"),
        driverCopy("Seattle", "Seattle, WA", "Washington", "Seattle"),
        driverCopy("Portland", "Portland, OR", "Oregon"),
        driverCopy("Minneapolis", "Minneapolis, MN", "Minnesota"),
        driverCopy("Atlanta", "Atlanta, GA", "Georgia"),
        driverCopy("Washington DC", "Washington, DC", "District of Columbia", "Washington"),
        driverCopy("Baltimore", "Baltimore, MD", "Maryland"),
      ],
    },
    {
      key: "hub-shift-lead",
      title: "Hub Shift Lead",
      department: "Operations",
      team: "Hubs",
      location: "London",
      address: { locality: "London", region: "England", country: UK },
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Hourly", currency: "GBP", min: 14.5, max: 16, interval: "1 HOUR" }] },
      body: `## What you'll do

You run a shift at one of our hubs. That's 8 to 20 riders and drivers, somewhere between 600 and 1,000 parcels, and a lot of small decisions made quickly. When the shift goes well, nobody notices. That's the goal.

## The shift, roughly

- Open up or take over from the last lead, and check who's in and who's off sick
- Make sure parcels from the shops are scanned, sorted and on the right shelf
- Get every rider out on time with a route that makes sense, and reshuffle when someone's bike has a flat
- Sort out the problems: a wrong address, a customer who isn't in, a florist who forgot to label anything
- Keep the hub safe and tidy: walkways clear, batteries charged properly, nothing stacked too high
- Hand over to the next lead with a short note on what happened

## You're right for this if

- You've supervised people before, in a warehouse, a shop, a kitchen, a depot or somewhere like that
- You stay calm when three things go wrong at once
- You're happy on your feet for a full shift and can lift 20 kg
- You have the right to work in the UK
- Bonus: you've ridden or driven deliveries yourself

## Hours

Early shift 6am to 2:30pm or late shift 1:30pm to 10pm, on a four-on, three-off rota. Weekends are part of the rota. You'll get your shifts four weeks ahead.

## Next steps

Apply here. A short phone call, then an hour at the hub with the hub manager, and an answer within a week.`,
      copies: [
        shiftLeadCopy("Manchester"),
        shiftLeadCopy("Birmingham"),
        shiftLeadCopy("Leeds"),
        shiftLeadCopy("Bristol"),
        shiftLeadCopy("Glasgow", "Scotland"),
        shiftLeadCopy("Liverpool"),
        shiftLeadCopy("Nottingham"),
      ],
    },
    {
      key: "customer-support",
      title: "Customer Support Associate",
      department: "Operations",
      team: "Customer Support",
      location: "Remote (US)",
      address: { country: US },
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "Hourly", currency: "USD", min: 18, max: 21, interval: "1 HOUR" }] },
      body: `## The role

When a parcel is late, lost or squashed, you're who people talk to. Some of them are shoppers waiting on a birthday cake. Some are shop owners whose whole afternoon depends on us. You'll handle around 60 conversations a day, by chat and email, with the odd phone call.

## What you'll do

- Answer chats and emails from customers and shops, quickly and like a person
- Track down parcels with our hub teams and riders, and tell people the truth about where things are
- Sort refunds and redeliveries within the limits we give you (they're generous)
- Spot patterns, like the same address failing every week, and flag them to the hub
- Write up the answers you keep giving, so the next person doesn't start from scratch

## About you

- You've done at least six months in customer support, retail or hospitality
- You write clear, friendly English, fast
- You can keep five chats open without mixing them up
- You have a quiet place to work and reliable internet
- You don't need to know anything about delivery. We'll teach you

## Hours and setup

Shifts run 8am to 4:30pm Eastern or 10am to 6:30pm Pacific, Monday to Friday, and you need to live in the US. We send you a laptop and a headset. Training is two weeks, paid, with a buddy for your first month.

## Applying

Apply here with a short note on the best support you've ever received, and why. We read every one.`,
      copies: [
        {
          key: "customer-support-spanish",
          location: "Remote (US)",
          address: { country: US },
          edits: [
            {
              find: "You write clear, friendly English, fast",
              replace: "You write clear, friendly English and Spanish, fast. Spanish is required: about half of this queue comes in Spanish",
            },
          ],
        },
        {
          key: "customer-support-nights",
          location: "Remote (US)",
          address: { country: US },
          compensation: { tiers: [{ title: "Hourly", currency: "USD", min: 20, max: 23, interval: "1 HOUR" }] },
          edits: [
            {
              find: "Shifts run 8am to 4:30pm Eastern or 10am to 6:30pm Pacific, Monday to Friday, and you need to live in the US.",
              replace: "This is the night shift: 10pm to 6:30am Eastern, Sunday night to Thursday night, and you need to live in the US.",
            },
          ],
        },
        {
          key: "customer-support-uk",
          location: "Remote (UK)",
          address: { country: UK },
          compensation: { tiers: [{ title: "Hourly", currency: "GBP", min: 12.5, max: 13.5, interval: "1 HOUR" }] },
          edits: [
            {
              find: "Shifts run 8am to 4:30pm Eastern or 10am to 6:30pm Pacific, Monday to Friday, and you need to live in the US.",
              replace: "Shifts run 8am to 4:30pm or 11:30am to 8pm UK time, Monday to Friday, and you need to live in the UK.",
            },
          ],
        },
      ],
    },
    {
      key: "hub-operations-manager",
      title: "Hub Operations Manager",
      department: "Operations",
      team: "Hubs",
      location: "Philadelphia, PA",
      address: { locality: "Philadelphia", region: "Pennsylvania", country: US },
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Salary", currency: "USD", min: 70000, max: 82000 }], bonus: true },
      body: `## The role

We have two hubs in Philadelphia: one in Fishtown, one just off East Passyunk. Between them they move about 2,200 parcels a day for 48 local shops, with 70 riders and drivers and five shift leads. You'll run both.

This is a hands-on job. You'll spend most days on the floor, not behind a desk, and you'll ride a route yourself at least once a month so you know what your team is dealing with. You report to our Regional Operations Director for the East Coast, Marisol, who ran the Brooklyn hubs for three years.

## What you'll own

- **People.** Hiring, scheduling and coaching your shift leads, and through them, every rider and driver. You'll run the weekly rota and approve time off
- **Numbers.** On-time delivery (we aim for 96% and Philadelphia is at 93%), damaged parcels (under 0.3%), cost per drop, and rider retention at 90 days
- **Safety.** Battery charging rules, bike and van checks, incident reports, and a monthly walk-through with our safety lead. No shortcuts here, ever
- **Shops.** You're the local face of Trundle & Pike for our partner shops. When a shop's unhappy, you go and see them
- **The building.** Leases are handled centrally, but the racks, chargers, broken roller door and pest control are yours

## Your first 90 days

- Month one: work every shift pattern at both hubs at least once. Ride routes. Meet all 48 shops, or as many as will have you
- Month two: fix the morning sort at Fishtown, which is where most of our late deliveries start
- Month three: hire and train two more shift leads ahead of the holiday season, when volume roughly doubles

## You'll do well here if

- You've managed a delivery depot, warehouse, retail store or restaurant with 30+ people for at least two years
- You're comfortable with a spreadsheet and you check the numbers every morning, but you know the answer is usually on the floor
- You can be firm and fair in the same conversation
- You don't mind early starts, the odd weekend, and being on call one week in four
- You live in or near Philadelphia, or will by your start date

## What you won't have to do

Pricing, shop contracts, payroll and the driver app are handled by central teams, so you can focus on the two buildings and the people in them. You'll get a weekly call with the other East Coast hub managers to share what's working, and to steal each other's ideas.

## Pay

$70,000 to $82,000 a year, depending on experience, plus a quarterly bonus tied to on-time delivery and rider retention.

## Hiring steps

A 30-minute call with our recruiter, a half-day at the Fishtown hub where you'll shadow a shift and talk to the leads, then a final conversation with Marisol. We'll give you an answer within two weeks of applying.`,
    },
    {
      key: "fleet-technician",
      title: "Fleet Maintenance Technician (E-bikes & Vans)",
      department: "Operations",
      team: "Fleet",
      location: "Brooklyn, NY",
      address: { locality: "Brooklyn", region: "New York", country: US },
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Hourly", currency: "USD", min: 26, max: 30, interval: "1 HOUR" }] },
      body: `## The job

Keep our New York fleet on the road. That's about 130 electric cargo bikes and 16 small electric vans, spread across five hubs in Brooklyn and Queens. You'll work from our workshop in Red Hook and drive our service van to the hubs for anything that can't come to you.

## What you'll fix

- Brakes, drivetrains, wheels and tires on cargo bikes. Lots of brakes
- Hub motors, controllers, wiring and displays on e-bikes
- Battery checks: spot the damaged or swollen ones and pull them before they become a problem
- Basic van work: tires, wipers, lights, 12V faults, pre-inspection checks. High-voltage work goes to the dealer, not you
- Keep a log of every repair, so we know which parts fail and how often

## You have

- At least two years as a bike mechanic, ideally with e-bikes
- Some light vehicle maintenance experience
- A valid driver's license and a clean record
- Your own basic hand tools (we supply the specialist ones)
- Patience for riders who describe every fault as "a weird noise"

## Hours

Monday to Friday, 7am to 3:30pm, plus one Saturday a month. Overtime when the holiday rush hits.

## To apply

Apply here, and tell us about the worst repair you've ever had to do.`,
    },
    {
      key: "routing-engineer",
      title: "Software Engineer, Routing",
      department: "Engineering",
      team: "Routing",
      location: "New York, NY",
      address: { locality: "New York", region: "New York", country: US },
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Salary", currency: "USD", min: 130000, max: 155000 }], equity: true },
      body: `## The problem

Every morning, each of our hubs has a few hundred parcels, a dozen riders and a handful of vans. Some parcels have to arrive before noon. Some shops close at 4pm and need collections before then. Cargo bikes can't take the expressway, vans can't stop on half the streets in Brooklyn, and it's raining in Seattle again.

Our routing service turns that into a route for every rider, in under 30 seconds, and keeps fixing it all day as new orders come in and riders fall behind. It works. It could work a lot better. Today about 7% of our deliveries are late, and we think half of that is the routes.

## What you'll do

- Improve how we build routes: better heuristics for vehicle routing with time windows, smarter splitting between bikes and vans, and re-routing during the day that doesn't confuse riders
- Make our travel time estimates honest. A cargo bike in Manhattan at 5pm is not a car, and our current model knows that only roughly
- Build tools for hub leads to see why the system made a choice, and to override it when they know better
- Run experiments in one hub before rolling changes out everywhere, and measure what actually changed
- Spend a day on the road with a rider every quarter. Everyone on the team does
- Take your turn on call, one week in six. Pages are rare, but when routing breaks at 6:45am, riders are standing in a hub waiting

## Our stack

- Python for the routing service and the solver glue, with a few hot paths in Rust
- PostgreSQL with PostGIS for everything geographic
- OpenStreetMap data and a self-hosted OSRM instance with our own cargo bike profile
- Kubernetes, on a major cloud provider
- React for the internal tools

## About you

- Three or more years writing production software, mostly in Python
- You've worked on routing, scheduling, logistics or another optimisation problem, at work or seriously on the side
- You care more about the late parcel than the elegant algorithm
- You're happy to be in our Gowanus office on Tuesdays and Thursdays

## Nice to have

- Experience with geospatial data and map matching
- Some Rust
- Operations research background, or you've read the papers and implemented a few

## The team

Five engineers and one data analyst, led by Priya, who wrote the first version of the router on a train between two hubs. The team ships to production several times a day.

## Hiring process

A call with Priya. A two-hour pairing session on a small routing problem (no trick questions, real code, your own editor). A system design conversation. A chat with our CTO. We aim to finish in under three weeks and we'll tell you where you stand after each step.`,
    },
    {
      key: "retail-partnerships",
      title: "Retail Partnerships Manager",
      department: "Commercial",
      team: "Partnerships",
      location: "London",
      address: { locality: "London", region: "England", country: UK },
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## The role

Our UK business grows one shop at a time. Last year we signed 210 independent shops across eight cities, from a cheese shop in Stoke Newington to a plant shop in Glasgow's West End. This year we want 400, and London is where most of them will come from.

You'll find the shops, walk in, and convince them that same-day delivery by cargo bike is worth it. Then you'll get them live and make sure they stay. You'll report to our UK Commercial Lead, Tom, and work closely with the hub managers, who know their neighbourhoods better than any map.

## What you'll do

- Build a list of the shops we want in each London neighbourhood, and go and meet them. In person, mostly. Shop owners don't answer cold emails
- Walk them through how it works: pricing, collection times, what happens when something goes wrong
- Agree terms within our pricing rules, and bring Tom in for the bigger deals, like a 12-shop bakery chain
- Get new shops live in under two weeks, with their first collection booked and their staff shown how to label parcels
- Check in with your shops after one month and three months, and fix what's annoying them
- Feed back what you hear: what shops want, what competitors are offering, which areas need a new hub

## What we're looking for

- Three or more years in field sales, account management or partnerships, ideally with small businesses
- You like walking into a shop and starting a conversation. Every day
- You can explain a price plainly and you don't oversell
- You're organised: our CRM is only as good as what you put in it
- You know London's high streets, or you're keen to learn every one of them

## Why shops say yes

Most of our shops sold online for years and posted everything, two or three days late, at their own cost. With us, a customer who orders at lunch gets it by teatime, and the shop pays a flat fee per drop that's often less than postage. Your job is mostly to show them that, honestly, with numbers from shops like theirs.

## Nice to have

- You've run a shop yourself, or worked in one for a long time
- Experience in logistics, delivery or e-commerce
- You ride a bike (handy for getting between shops)

## How it works

Hybrid: Monday mornings at our office near Old Street, the rest of the week out in the neighbourhoods, with one day from home if you want it. Pay is a base salary plus a bonus on shops signed and still active after three months. We'll talk numbers on the first call.

## Interview steps

A call with Tom, a morning out visiting three shops together, and a short presentation on how you'd crack one London neighbourhood of your choice.`,
    },
  ],
};
