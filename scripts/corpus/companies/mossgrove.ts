// Mossgrove Robotics: invented. Autonomous pallet-moving robots for warehouses, Pittsburgh.
import type { CompanySpec, JobSpec } from "../types";

const PITTSBURGH = { locality: "Pittsburgh", region: "Pennsylvania", country: "United States" };
const CHICAGO = { locality: "Chicago", region: "Illinois", country: "United States" };

const pgh = (job: Omit<JobSpec, "location" | "address">): JobSpec => ({
  ...job,
  location: "Pittsburgh, PA",
  address: PITTSBURGH,
});

export const mossgrove: CompanySpec = {
  slug: "mossgrove",
  urlSegment: "Mossgrove%20Robotics",
  style: { headings: "h1", boldInHeadings: false, lists: "li-p", paragraphAttr: false, spacer: true },
  about: `## About Mossgrove Robotics

Mossgrove builds robots that move pallets, so people don't have to spend eight hours a shift driving a forklift in circles. Our Ox robots pick up a standard 48-by-40 pallet at a dock door, carry up to 3,000 pounds across a busy warehouse floor, and set it down in a rack slot or a staging lane without anyone touching a joystick.

We started in a garage in Lawrenceville in 2019. Today we're about 150 people. Engineering works together in a converted steel-fabrication building on the Allegheny River, and our field crews are spread across the country. More than 900 Ox robots run in 41 distribution centers in the US, and last year they moved 38 million pallets. We think that number should be a billion.

We build the whole stack ourselves: chassis, sensors, firmware, autonomy and fleet software. When a robot stops at 3 a.m. in a freezer in Memphis, it's our problem, and we like it that way.`,
  benefits: `## What we offer

- Medical, dental and vision insurance: we pay 100% of premiums for you and 80% for your dependents
- 401(k) with a 4% match that vests from day one
- Stock options for every full-time employee
- 20 days of PTO, 11 company holidays, and the whole office closes between Christmas and New Year's
- 16 weeks of fully paid parental leave for every parent
- Catered lunch three days a week at the Pittsburgh shop, and a $100 monthly transit or parking stipend

Mossgrove Robotics is an equal opportunity employer. We consider all qualified applicants without regard to race, color, religion, sex, sexual orientation, gender identity, national origin, disability or veteran status. If you need an accommodation at any point while you interview, tell your recruiter and we'll make it happen.`,
  jobs: [
    pgh({
      key: "junior-embedded-engineer",
      title: "Junior Embedded Software Engineer",
      department: "Engineering",
      team: "Firmware",
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Pittsburgh", currency: "USD", min: 95000, max: 115000 }], equity: true },
      body: `## The job

Every Ox robot has eleven microcontrollers in it. They run the drive motors, the lift mast, the battery pack, the bumper strips, the safety-rated stop circuit and the little LED ring that tells a warehouse worker what the robot is about to do. All of that firmware is written in Rust, and we want a new engineer to help us write more of it.

This is a junior role, and we mean it. New grads are welcome. If you spent three years on a university robotics team, wiring motor controllers at 2 a.m. before a competition, that counts as experience here and we want to hear about it. Same goes for a Rust side project you're proud of, a drone you built from parts, or a keyboard whose firmware you rewrote because the stock one annoyed you.

You'll join the firmware team: six engineers who sit next to the hardware lab, so the board you're debugging is never more than thirty feet away. Your manager is Priya, who wrote the first motor controller firmware on a breadboard in the garage.

## What you'll actually work on

- Drivers and features for the boards in the lift and drive systems, written in embedded Rust with no standard library, on 32-bit microcontrollers running RTIC
- The CAN bus protocol our boards use to talk to each other and to the main compute module, including the tooling that decodes it when something goes wrong
- Hardware-in-the-loop tests: we run every firmware change against real boards on a rack in the lab before it goes near a robot
- Over-the-air updates, so a fix can reach 900 robots in 41 buildings without a technician plugging in a cable
- Your first month: you'll ship a small change to the LED ring firmware, ride along on a robot test in our practice warehouse, and pair with a senior engineer on a driver bug

## What we're looking for

- A degree in computer science, electrical or computer engineering, or something close, finished by summer 2027, or equivalent experience
- You've written Rust, in class, at an internship or on your own time, and you want to write a lot more of it
- You understand what an interrupt is, what a register is, and why you can't just allocate memory whenever you feel like it on a microcontroller
- You're not afraid of a scope or a logic analyzer, even if you've only used one a few times
- You ask questions when you're stuck instead of quietly losing a week

## Nice to have

- C or C++ on microcontrollers, since a couple of our older boards still run it
- Experience with CAN, SPI, I2C or UART at the wire level
- Any time on a competition robot: FIRST, a university rover, a combat robot, anything that had to work on the day

This role is full-time and on-site at our shop in Pittsburgh's Strip District, Monday to Friday. We'll help with relocation if you're moving here after graduation.`,
    }),
    pgh({
      key: "robotics-software-intern",
      title: "Robotics Software Intern (Summer 2027)",
      department: "Engineering",
      team: "Autonomy",
      employmentType: "Intern",
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Intern", currency: "USD", min: 38, max: 45, interval: "1 HOUR" }] },
      layout: ["about", "role"],
      body: `## Summer 2027 at Mossgrove

Our interns don't get a sandbox project that gets thrown away in August. Last summer, one intern rewrote how Ox robots queue at a congested dock door, and that code now runs in 30 buildings. Another built the tool our field techs use to replay a robot's sensor data from a tablet. We'd like you to do something like that.

The internship runs for twelve weeks, from early June to late August, on-site at our Pittsburgh shop. You'll be paired with a mentor on one of our software teams (autonomy, perception, fleet or firmware, depending on what you want and what you're good at), and you'll own a real project with a real deadline.

## The kind of work you could do

- Write ROS 2 nodes in C++ or Rust that run on the robot's main compute module
- Build a simulation scenario that reproduces a bug a robot hit in a real warehouse, then fix the bug
- Improve the tooling we use to record, replay and label sensor logs from the fleet
- Port a C++ component to Rust, which is where we're slowly moving the parts of the stack that run close to the hardware
- Test your code on a real robot in our 20,000-square-foot practice warehouse, with real pallets, before the end of the summer

## Who we're looking for

- You're working toward a bachelor's or master's degree in computer science, robotics, electrical engineering, mechanical engineering or a related field, and you'll be returning to school in the fall of 2027
- You've written a meaningful amount of code in C++ or Rust; ideally both, but one is fine
- You've worked with robots in some way: a university robotics team, a research lab, a class project with ROS 2, or a robot you built in your basement
- You're comfortable on Linux and with a command line
- You can tell us, in plain words, about a bug that took you a long time to find

## Pay and perks

We pay $38 to $45 an hour depending on your year and experience, for 40 hours a week. Interns who are moving to Pittsburgh for the summer get a $3,000 housing stipend and a round-trip travel reimbursement. You'll get the same catered lunches as everyone else, a mentor who has blocked time for you every day, and a seat at our end-of-summer demo day, where interns show their work to the whole company. Many of our full-time engineers started as interns.

## How to apply

Send us a resume and, if you have one, a link to something you built: a repository, a video of your team's robot, a write-up of a project. A short note about why robots and why Mossgrove helps us more than a formal cover letter. The process is a 30-minute call with a recruiter, one technical interview with two engineers (we'll write code together and talk through a robotics problem, no trick questions), and a final conversation with your future mentor. The whole thing usually takes about three weeks.

Applications open in September 2026 and we interview on a rolling basis through January, so applying early helps.`,
    }),
    pgh({
      key: "perception-engineer",
      title: "Senior Perception Engineer",
      department: "Engineering",
      team: "Perception",
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Pittsburgh", currency: "USD", min: 165000, max: 200000 }], equity: true },
      body: `## The problem

A warehouse looks tidy in a brochure. In real life it is a mess, and our robots have to see through the mess. Pallets come in wrapped in torn black stretch film that swallows lidar returns. Fork pockets are half blocked by a broken deck board. A worker in a reflective vest walks out from behind a rack two meters in front of the robot. The dock door opens and the afternoon sun blows out every camera on that side. In cold storage, the lenses fog every time a robot drives out of the freezer into the warm staging area.

Our perception stack handles all of that today, across more than 900 robots, well enough that customers trust Ox robots to work next to their people on every shift. It doesn't handle it well enough for where we're going next: trailer loading, which means picking pallets out of the back of a 53-foot trailer where the light is bad, the floor is sloped and the pallets are jammed in against each other.

We're looking for a senior perception engineer to lead a big part of that work.

## What you'll own

- Pallet and fork-pocket detection from fused lidar and stereo camera data, including the long tail of damaged, wrapped, overhanging and double-stacked loads
- Estimating the 6-DoF pose of a pallet precisely enough to put the forks in on the first try, with a margin of about two centimeters on each side
- People and obstacle detection that feeds our safety layer, where a missed detection is not acceptable and a false positive stops a robot and costs a customer throughput
- The datasets: deciding what to log from the fleet, what to label, and how to measure whether a model is better before it ships to a single robot
- Running models on the robot's onboard compute, which has a fixed power budget and has to keep the full stack at 20 Hz

## The team

You'll join a perception team of seven, split between classical geometry people and learning people, and you'll be the person who makes sure those two halves agree. Our team lead, Marcus, came from a self-driving truck program; our newest engineer came straight out of a PhD on point-cloud segmentation. We work hand in hand with the motion planning team, because how confident perception is changes how carefully a robot should approach a pallet.

Engineering at Mossgrove is on-site. That's not a policy for its own sake: our practice warehouse is down the hall, and the fastest way to understand a perception failure is to stand next to the robot that had it. Most perception engineers spend part of most days on the test floor.

## What we're looking for

- Six or more years building perception systems that ran on real robots or vehicles, not only on benchmarks
- Strong C++, plus Python for the training and evaluation side
- Deep experience with point clouds and camera data: calibration, registration, segmentation, and fusing sensors that disagree
- You've trained and deployed neural networks on constrained hardware, and you know what to cut when a model doesn't fit
- You think about failure cases first. When you look at a new detector, your first question is where it breaks
- You can mentor: we have two mid-level engineers who would learn a lot from you

## Bonus points

- Experience with safety-rated systems, or with standards like ISO 3691-4 for driverless industrial trucks
- ROS 2 in production
- Time spent in warehouses, ports, mines or farms, anywhere sensors get dirty

## How we interview

A call with Marcus, a technical deep dive into a perception system you've built (bring your own slides, or none), a coding session in C++, and an on-site day in Pittsburgh where you meet the team and watch the robots run. We pay for your travel and your hotel, and we try to make a decision within a week of your on-site visit.

## Pay

The base salary range for this role is $165,000 to $200,000, plus stock options. Where you land in that range depends on your experience; we don't negotiate based on your previous salary.`,
    }),
    pgh({
      key: "motion-planning",
      title: "Motion Planning Engineer",
      department: "Engineering",
      team: "Autonomy",
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Pittsburgh", currency: "USD", min: 140000, max: 175000 }], equity: true },
      body: `## Why this job is hard (and fun)

An Ox robot is two and a half meters long with its forks out, it weighs about a ton and a half empty, and it carries up to 3,000 pounds on forks that stick out in front of it like a pair of lances. It has to drive that load through aisles that are sometimes only 30 centimeters wider than the robot, around a person who just stepped off a pick ladder, past another robot coming the other way, and into a rack slot with a few centimeters to spare on either side. Then it has to do it again, about 400 times a shift, without ever tipping a load. And it has to be fast about it, because our customers pay us per pallet moved, and a robot that creeps politely around every obstacle is a robot nobody renews.

That is the motion planning team's job. We write the code that decides where every robot goes and how it gets there, from the long route across the building down to the last 30 centimeters of a fork insertion.

## What you'll work on

- Our lattice-based global planner, which plans routes through a building map for robots with a fork-first, rear-steer kinematic model that does not behave like a car
- The local planner and controller, an MPC that tracks the planned path while respecting load-dependent limits on acceleration and turning so a tall pallet stays upright
- Precision docking: the last approach to a pallet or rack slot, where perception's estimate of the pallet keeps updating as the robot gets closer and the plan has to update with it
- Multi-robot traffic: right of way at intersections, reservation of narrow aisles, and keeping 40 robots in one building from deadlocking at a single dock door
- Simulation and regression testing, because every planner change runs against thousands of recorded scenarios before it reaches a robot
- Debugging real incidents from the fleet: when a robot hesitates for twelve seconds in an aisle in Ohio, you'll replay the logs and figure out why

## What a week looks like

Mondays we look at the past week's fleet data: where robots stopped, where they slowed down, where an operator had to step in. Most of the week is design and code. At least once a week you'll be on the test floor with a laptop on a cart, watching a robot try your change on real pallets. Every few months you'll visit a customer site to see the planner working in a building you didn't design.

## You're probably a fit if

- You have four or more years of experience in motion planning or controls for mobile robots, vehicles, drones or manipulators
- You write production C++ and you care about real-time performance: our planning loop has a hard 50-millisecond budget
- You know search-based and optimization-based planning well enough to choose between them for a given problem, and to explain why
- You're comfortable with the math: kinematics, dynamics, numerical optimization, a little probability
- You've had code of yours run on a physical robot and you've learned to be humble about it

## Extra credit

- Experience with multi-agent path finding or fleet coordination
- Non-holonomic or articulated vehicles: forklifts, tractor-trailers, tuggers
- Rust, which we use more and more in the parts of the stack that run close to the hardware

## Where and how

This role is on-site in Pittsburgh, five days a week, with occasional travel to customer sites (around four trips a year). You'll report to Danielle, our autonomy lead, and work alongside four other planning engineers.

We pay $140,000 to $175,000 base, plus stock options, depending on your experience. The interview process has four steps: an intro call, a planning design discussion, a C++ coding exercise, and an on-site visit to Pittsburgh where you'll meet the team and see a robot run your favorite edge case, if you have one.`,
    }),
    {
      key: "field-service-tech",
      title: "Field Service Technician",
      department: "Field Operations",
      team: "Service",
      location: "Reno, NV",
      address: { locality: "Reno", region: "Nevada", country: "United States" },
      secondaryLocations: [
        { location: "Columbus, OH", locality: "Columbus", region: "Ohio", country: "United States" },
        { location: "Memphis, TN", locality: "Memphis", region: "Tennessee", country: "United States" },
      ],
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Hourly", currency: "USD", min: 30, max: 38, interval: "1 HOUR" }] },
      body: `## Keep the robots running

Our field service technicians are the reason customers trust us. When an Ox robot throws a fault at a distribution center, you're the person who walks out onto the floor, figures out what's wrong and gets it back to work, often while a shift supervisor watches the clock.

We're hiring technicians in three of our busiest hubs: Reno, Nevada; Columbus, Ohio; and Memphis, Tennessee. Each hub covers between four and eight customer sites within about a two-hour drive. You'll be based at one hub and spend most days at customer sites, with a company van, tools and a laptop.

## What you'll do

- Diagnose and repair Ox robots on site: drive units, lift masts, hydraulics, batteries, sensors, bumpers and wiring harnesses
- Run preventive maintenance on a schedule, so problems get caught on a Tuesday afternoon instead of during the peak shift
- Swap modules, calibrate sensors and load firmware updates, following our procedures and using our diagnostics software
- Write clear service reports: what failed, what you did, and what you think caused it, because our engineers in Pittsburgh read every one
- Train customer staff on how to work safely around the robots and how to handle the simple stuff themselves
- Take your turn on the on-call rotation, about one week in five, for after-hours calls

## What you bring

- Two or more years fixing industrial equipment: forklifts, conveyors, packaging lines, automated storage systems, or similar
- Solid electrical and mechanical troubleshooting skills, including reading schematics and using a multimeter without thinking twice
- Comfort with laptops and software tools; you don't need to code, but you'll connect to a robot and read its logs
- A valid driver's license and a clean driving record
- Able to lift 50 pounds, work on your feet for a full shift, and work in cold storage facilities that run at -10°F
- A technical certificate, an associate's degree, or military maintenance experience is a plus, not a requirement

## The details

Pay is $30 to $38 an hour, depending on experience, with time and a half for overtime and a $250 weekly stipend when you're on call. Most weeks are 40 hours, Monday through Friday, with occasional weekend work during customer go-lives. You'll start with two weeks of paid training at our Pittsburgh shop, where you'll take an Ox apart and put it back together, then shadow a senior tech in your hub for a month.`,
    },
    pgh({
      key: "hardware-test",
      title: "Hardware Test Engineer",
      department: "Engineering",
      team: "Hardware",
      isRemote: false,
      workplaceType: "OnSite",
      body: `## Break it here, not in the field

Before a new part goes into an Ox robot, somebody has to try very hard to break it. That's you.

Our robots work two or three shifts a day, seven days a week, in buildings that range from 105°F summer cross-docks in Phoenix to frozen-food warehouses at -10°F. They hit dock plates, get clipped by forklifts driven by people, and get pressure-washed by customers who were told not to. Every failure we find in our lab is one a customer never sees. We'd like to find a lot more of them.

## What you'll do

- Plan and run test campaigns for new hardware: drive units, lift masts, battery packs, sensor mounts, enclosures and harnesses
- Run environmental testing in our thermal chamber, plus vibration, shock, ingress and drop tests
- Build accelerated life tests that put a year of warehouse duty cycles on a component in six weeks
- Design and build test fixtures and rigs, with the mechanical and electrical engineers who designed the part
- Write test procedures and reports that are short, specific and readable by someone who wasn't in the room
- Take apart failed parts that come back from the field, find the root cause, and push for the design change

## What we're looking for

- A degree in mechanical, electrical or mechatronics engineering, and three or more years of hardware testing or validation
- Hands-on skills: you can wire up a data acquisition system, mount a strain gauge and use a torque wrench properly
- Python, enough to automate a test rig and make sense of the data it produces
- Familiarity with reliability methods like DFMEA, HALT/HASS or Weibull analysis
- Strong opinions, loosely held, about what a test actually proves

## Nice extras

- Experience with lithium-ion battery testing or abuse testing
- Familiarity with UL, IEC or ISO standards for industrial vehicles
- Time spent in a heavy-equipment, automotive or aerospace test lab

## Where you'll work

This job is on-site in our Pittsburgh lab, full time. The lab has a walk-in thermal chamber that goes from -40°F to 160°F, a shaker table big enough for a full drive unit, and a ramp we built to drop robots off a simulated dock plate. You'll report to Kenji, our hardware lead. The salary range is $105,000 to $125,000.`,
    }),
    {
      key: "deployment-manager",
      title: "Deployment Project Manager",
      department: "Field Operations",
      team: "Deployments",
      location: "Remote (US)",
      address: { country: "United States" },
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "US", currency: "USD", min: 110000, max: 130000 }] },
      body: `## Bringing a new building to life

From the day a customer signs to the day 30 Ox robots are moving pallets on their night shift, there are about 14 weeks of work. Somebody has to run all of it: the site survey, the building map, the network, the safety review, the charger installation, the training, the first shaky week of live operations. That person is a deployment project manager.

We're hiring a deployment PM to lead several of those launches at once. You'll work from home anywhere in the continental US and travel about 50% of the time, usually for a few days at a stretch and more heavily during go-live weeks.

## What you'll do

- Own the deployment plan for each site, from kickoff to handoff to our customer success team
- Be the customer's main point of contact during deployment: their operations director, their IT team, their safety manager and their facilities crew
- Coordinate our people: field technicians, the mapping crew, software engineers tuning the site, and trainers
- Spot what will go wrong before it does: late charger electrical work, a Wi-Fi survey nobody booked, a rack layout change nobody told us about
- Run go-live weeks on site, which sometimes means being in a warehouse at 4 a.m. when the first shift starts
- Send what you learned back to Pittsburgh, so the next deployment goes smoother than the last one

## You might be a fit if

- You've managed three or more years of complex, on-site projects: warehouse automation, material handling, construction, manufacturing lines, or industrial IT
- You can keep five customers, twenty internal people and a hundred open tasks straight without dropping one
- You're calm with a frustrated customer and direct with your own team
- You're comfortable around industrial equipment and warehouse operations, and you understand what a shift change or a peak season means to a customer
- You can travel half the time, including occasional weekends

## Bonus

- PMP certification or similar
- Experience deploying robots, AGVs, conveyors or automated storage systems
- Basic networking knowledge: you know enough about Wi-Fi coverage to ask the right questions

Base salary for this role is $110,000 to $130,000. Travel is fully covered, and you'll get a company card, airline and hotel status within about a year, and a quiet hotel room more often than you'd think.`,
    },
    {
      key: "enterprise-ae",
      title: "Enterprise Account Executive, Logistics",
      department: "Sales",
      team: "Enterprise",
      location: "Chicago, IL",
      address: CHICAGO,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: {
        tiers: [{ title: "OTE", currency: "USD", min: 250000, max: 300000, ote: true }],
        commission: true,
      },
      body: `## Sell robots to the people who move America's freight

Third-party logistics providers run some of the biggest warehouses in the country, and they're under constant pressure: tighter margins, shorter contracts, and a hard time hiring forklift drivers for night shifts. Mossgrove robots help them with all three. We need an enterprise account executive who can bring that to the top 3PLs and large shippers in the Midwest.

You'll be based in our Chicago office, a sales hub of eight people in the West Loop, in the office Tuesday through Thursday and on the road or at home the rest of the week. You'll report to our VP of Sales, Ray.

## The role

- Own a territory of about 60 named enterprise accounts across Illinois, Indiana, Wisconsin, Ohio and Michigan
- Run complex sales cycles, typically six to twelve months, that start with a single site pilot and grow into multi-site rollouts
- Sell to operations VPs, CFOs and heads of engineering at the same time, each of whom cares about something different
- Build ROI cases with our solutions engineers using real data from the customer's building: pallet moves per hour, labor costs, damage rates
- Bring customers to see robots running in a live building, and host them at our Pittsburgh shop
- Negotiate robots-as-a-service contracts with multi-year terms and per-pallet pricing

## Who you are

- Seven or more years of enterprise sales experience, with at least three selling into logistics, supply chain or manufacturing operations
- A track record of closing six- and seven-figure deals and building them into larger accounts
- Comfortable on a warehouse floor in steel-toe boots, and equally comfortable in a boardroom
- You know how 3PL contracts work and why a customer's contract renewal date matters to your deal
- Willing to travel about 40% of the time

## Compensation

On-target earnings for this role are $250,000 to $300,000, split 50/50 between base salary and commission, with no cap on commission. You'll also get stock options and the full Mossgrove benefits package. Your first quarter comes with a guaranteed draw while you build pipeline, because nobody closes a robot deal in their first ninety days.`,
    },
    {
      key: "solutions-engineer",
      title: "Solutions Engineer",
      department: "Sales",
      team: "Solutions",
      location: "Chicago, IL",
      address: CHICAGO,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## The engineer in the sales room

When a warehouse operator asks "Can your robots handle our building?", the answer has to be true. Our solutions engineers make sure it is. You'll be the technical partner to our account executives, turning a customer's floor plan, throughput targets and messy reality into a robot deployment that works, and a proposal that's honest about what it will take.

This role sits in our Chicago office with the sales team. We work hybrid, three days a week in the office, and you'll be on the road roughly a third of the time for site visits.

## What you'll do

- Visit customer warehouses to walk the floor, measure aisles, look at the racking, check the floor condition and watch how pallets actually flow
- Build simulations of how many Ox robots a site needs, where the chargers go and what throughput the customer can expect
- Write the technical sections of proposals and answer the long security, IT and safety questionnaires that enterprise buyers send
- Run demos, both at customer sites and at our Pittsburgh practice warehouse
- Bring what customers ask for back to product and engineering, with enough detail that they can act on it
- Hand off cleanly to the deployment team once a deal closes, so nobody has to rediscover what you learned

## What we're looking for

- Four or more years in a technical customer-facing role: solutions engineering, sales engineering or applications engineering, ideally in warehouse automation, material handling or industrial equipment
- An engineering degree or equivalent hands-on experience
- You can read a CAD floor plan and spot the problem before the customer does
- You're comfortable with numbers: throughput models, cycle times, ROI
- You explain technical constraints clearly to people who aren't engineers and don't want to be
- Some scripting skill (Python or similar) is a plus, since our simulation tools are scriptable

## Why this job

You'll see more warehouses in a year than most people see in a career, and you'll be the person who decides whether a site is ready for robots. Solutions engineers here have a direct line to the autonomy and fleet teams in Pittsburgh, and several of the product's best features started as a note from one of them.`,
    },
    pgh({
      key: "mechanical-engineer",
      title: "Mechanical Engineer II",
      department: "Engineering",
      team: "Hardware",
      isRemote: false,
      workplaceType: "OnSite",
      body: `## About the team

The mechanical team designs everything on an Ox you can touch: the steel chassis, the lift mast, the forks, the drive wheel assemblies, the sensor mounts and the bumpers that keep everyone safe. There are nine of us. We design in-house, build prototypes in our own machine shop, and test them on the floor right next to our desks.

We're working on the next generation of Ox, which will lift pallets higher, carry them faster and cost less to build. We need another mechanical engineer to help us get there.

## What you'll be doing

- Design mechanical parts and assemblies in CAD, from early concepts to drawings ready for production
- Run hand calculations and FEA on structural parts, especially the mast and forks, which carry heavy loads with large safety margins
- Design for manufacturing: sheet metal, weldments, machined parts and castings, working closely with our suppliers
- Build and test prototypes, usually with your own hands in the shop
- Investigate failures from the field and fix them in the design
- Own a subsystem of the next-generation robot from design review to production release

## What you bring

- A bachelor's degree in mechanical engineering and two to five years of experience designing hardware that got built and shipped
- Strong CAD skills and GD&T fluency
- Experience with structural analysis and FEA, plus the judgment to know when a hand calculation is enough
- Comfort in a machine shop: you've run a mill or a lathe, or at least spent enough time with the people who do to understand what's hard to make
- Clear, honest communication in design reviews

## Nice to have

- Experience with vehicles, material handling equipment or heavy machinery
- Hydraulics or linear motion design
- Experience moving a product from prototype to volume production

## The fine print

This is an on-site role in Pittsburgh, paying $100,000 to $120,000 a year depending on experience. You'll report to Ana, who leads the mechanical team, and you'll get a real bench in the shop on your first day, not a shared one. Interviews include a design review of a part you've worked on, so pick one you know inside out, warts included.`,
    }),
    pgh({
      key: "technical-writer",
      title: "Technical Writer",
      department: "Field Operations",
      team: "Documentation",
      isRemote: null,
      workplaceType: null,
      body: `## Write the manual people actually read

Field technicians, warehouse supervisors and customer safety managers all depend on our documentation, often while standing next to a robot that isn't doing what they expected. We need a technical writer to make our manuals, repair procedures and training materials clear enough to use with gloves on.

You'll work with engineers and field technicians to write service procedures, operator guides and safety documentation, and keep them up to date as the robot changes. You'll spend time on the test floor and the occasional customer site, because you can't write a good repair procedure without doing the repair yourself at least once.

We're looking for someone with three or more years of technical writing for hardware, industrial equipment or machinery, who is comfortable with structured documentation and illustration tools and can turn an engineer's rough notes into steps anyone can follow.`,
    }),
    pgh({
      key: "recruiter",
      title: "Technical Recruiter",
      department: "People",
      team: "Talent",
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## Help us hire the people who build robots

We plan to hire about 40 engineers over the next year: perception, planning, firmware, mechanical and electrical engineers, plus a lot of field technicians. We need a technical recruiter who can find them, convince them, and give every candidate a good experience, even the ones we don't hire.

You'll own searches from kickoff to offer, partner closely with hiring managers, and source candidates who aren't looking yet. You'll work hybrid from our Pittsburgh office, three days a week.

You should have three or more years of technical recruiting experience, ideally for hardware or robotics teams, and enough curiosity about the technology to understand the difference between a perception engineer and a controls engineer. The salary range is $80,000 to $95,000.`,
    }),
    pgh({
      key: "supply-chain",
      title: "Supply Chain Manager",
      department: "Operations",
      team: "Manufacturing",
      isRemote: false,
      workplaceType: "OnSite",
      body: `## Building robots at scale

We build Ox robots in our own assembly facility in Pittsburgh, about 25 a month today, and we're planning to triple that over the next 18 months. Every robot has more than 1,400 parts from about 120 suppliers: steel weldments from Ohio, motors from Germany, lidar units from Asia, and battery cells that everyone in the world wants at the same time.

We're looking for a supply chain manager to make sure the right parts show up at the right time, at the right price, as we scale up.

## What you'll own

- Supplier management for our most critical components, including negotiating contracts, managing performance and building relationships that hold up when things get tight
- Demand and supply planning, turning our production plan into purchase orders and making sure we never stop a line for a missing part
- Risk: identifying single-source parts and long lead times, finding second sources, and deciding what to stock ahead
- Cost reduction, working with engineering on design changes and with suppliers on volume pricing
- Building the systems and processes, because some of today's planning still lives in spreadsheets that one person understands
- Growing a small team of two buyers and a planner

## What you bring

- Six or more years in supply chain, procurement or materials management for a hardware manufacturer, ideally automotive, industrial equipment or robotics
- Experience scaling production from low volume to high volume
- Strong negotiation skills, and the patience to build supplier relationships over years
- Comfort with ERP systems and data; you'll build the planning models yourself if you need to
- Familiarity with tariffs, import compliance and global logistics
- APICS or ISM certification is a plus

## How you'll work

This is an on-site role at our Pittsburgh facility, because the job is easier when you can walk out to the assembly line and look at the parts. You'll report to our VP of Operations, Teresa, and travel to supplier sites a few times a year, in the US and abroad. If you've ever chartered a plane to get a pallet of connectors to a factory before Monday, we'd love to hear that story.`,
    }),
  ],
};
