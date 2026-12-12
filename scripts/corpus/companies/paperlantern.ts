// Paperlantern: invented. Makes Wickframe, an open-source durable workflow engine, and sells a hosted
// cloud for it. Fully remote, ~80 people. Voice: developer to developer, casual, opinionated.
import type { CompanySpec } from "../types";

export const paperlantern: CompanySpec = {
  slug: "paperlantern",
  urlSegment: "paperlantern",
  style: { headings: "h2", boldInHeadings: false, lists: "li", paragraphAttr: false, spacer: false },
  about: `## who we are

Paperlantern makes Wickframe, an open-source durable workflow engine, and runs Paperlantern Cloud, the hosted version for teams who'd rather not operate it themselves. You write a workflow as ordinary code. Wickframe persists every step, so when a process dies halfway through charging a card or provisioning a cluster, it resumes exactly where it stopped instead of doing the thing twice, or not at all.

Wickframe has around 14,000 stars on our public repository and a few hundred outside contributors, and it runs in production everywhere from three-person startups to banks that won't let us put their logo on the website. The cloud is what pays the bills.

We're about 80 people in 25 countries. No HQ, no office, no "core hours" beyond a four-hour overlap with your own team. Most decisions get made in writing, in RFCs anyone in the company can comment on, and we'd rather argue on a doc than in a meeting.`,
  benefits: `## pay, and the rest of it

One global salary band per role, in US dollars, wherever you live. We know the case for location-based pay and we don't buy it: the work is worth the same from Lagos or Lisbon. The range in the ad is the real range, and where you land in it depends on the level we agree on, not on how hard you negotiate.

- Equity on most roles (when it's offered, the ad says so), with a ten-year exercise window
- 30 days off plus your local public holidays, and managers who nag you to take them
- $2,000 a year for your home setup, and a laptop of your choice every three years
- $1,500 a year for learning: conferences, books, courses, that one expensive textbook
- 16 weeks of fully paid parental leave, for any parent
- One company offsite a year, somewhere with good coffee and patchy Wi-Fi

We hire through an employer of record where we don't have an entity, so you get proper local employment rather than a contractor arrangement. We're an equal opportunity employer; if you need adjustments anywhere in our process, say so and we'll make them.`,
  jobs: [
    {
      key: "systems-engineer-storage",
      title: "Systems Engineer, Storage",
      department: "Engineering",
      team: "Storage",
      location: "Remote (Worldwide)",
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "Global", currency: "USD", min: 150000, max: 190000 }], equity: true },
      body: `## the short version

Every Wickframe workflow is a log. Each step a workflow takes (start an activity, wait on a timer, receive a signal) gets appended, fsynced, and replayed if the worker crashes. That log lives in our storage engine, which we wrote ourselves, in Zig, and which is the reason a single Wickframe node can sustain about 40,000 durable steps a second on a modest NVMe box.

We're hiring one more engineer onto the storage team. There are three of you now: Mireille, who wrote the first version on a long weekend and has regretted parts of it ever since; Tavish, who owns compaction; and Joon, who owns replication. You'd report to Mireille.

## why Zig, since you're going to ask

We started in Rust. We liked it. We hit a wall around explicit allocation: we wanted every allocation on the hot path to come from an arena we controlled, and we wanted to see that at the call site, not infer it. Zig gave us that, plus comptime for the record codecs, plus painless C interop with the io_uring bindings. The cost is real: a young language, a standard library that moves under you, a smaller hiring pool. We think it's been worth it, and we'll happily show you the bits where we're less sure.

You do not need to have written Zig professionally. Almost nobody has. You need to be very good at one systems language (C, C++, Rust, whatever) and curious enough to pick up another in a few weeks.

## what's on the table for the next year

- **Tiered storage.** Long-running workflows (some customers have ones that sleep for 18 months) shouldn't pin hot disk. We want cold history moved to object storage and paged back in transparently on replay. There's an RFC; it has 140 comments and no consensus.
- **Compaction that doesn't spike p99.** Today a big compaction can push append latency from 2 ms to 30 ms for a few seconds. Customers notice. Tavish has ideas, and wants someone to argue with.
- **A format change without a flag day.** We need to version the on-disk record format so a mixed-version cluster can roll forward and back. Getting this wrong loses data, so it'll be slow, careful and very well tested.
- **Deterministic simulation.** We run a simulator that injects disk faults, torn writes and clock skew. It has found eleven bugs this year that no test would have. We want it to cover replication too.

## you'll probably be good at this if

- You've built or worked deep inside a storage engine, database, filesystem, message log or something similarly unforgiving
- You understand what fsync does and doesn't promise, on Linux, on real disks, and you have opinions about O_DIRECT
- You can read a flame graph and a perf trace and tell a story from them
- You treat tests as the product: property tests, fuzzing, fault injection, the works
- You write clearly. Most of the hard work here happens in design docs before anyone types code

## stuff that would be nice but isn't required

- Contributions to an open-source database or storage project
- Experience with io_uring, SPDK or other low-level I/O paths
- Familiarity with consensus protocols, Raft in particular

## how it works day to day

The storage team works mostly asynchronously across Montréal, Lyon and Seoul. You'll have one weekly call with the team, one with Mireille, and a rotating week of on-call for the cloud roughly every six weeks (paid extra, and pages for the storage layer are rare; we'd like to keep it that way). All of the engine is open source, so most of your work will be public, reviewed by outside contributors as well as us.

## hiring process

A 30-minute intro call, a 90-minute technical conversation where we walk through a real storage bug we shipped and how you'd have found it, a written exercise (a short design doc on a problem we give you, paid at $400), and a final chat with our CTO. No leetcode. Usually three weeks end to end.`,
    },
    {
      key: "compiler-engineer",
      title: "Compiler Engineer, Workflow DSL",
      department: "Engineering",
      team: "Language",
      location: "Remote (Worldwide)",
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "Global", currency: "USD", min: 160000, max: 200000 }], equity: true },
      body: `## the problem

Most people write Wickframe workflows in Go, TypeScript or Python using our SDKs. That works, but durable execution puts a strange rule on your code: it has to be deterministic on replay. Call the system clock, iterate a hash map, spawn a thread, and your workflow can diverge from its own history on a retry. The SDKs catch some of this at runtime. Catching it at runtime is too late.

So two years ago we built Lantern, a small typed language for workflow definitions. Lantern makes non-determinism a type error. Timers, signals, retries and compensation are first-class syntax rather than library calls, and the compiler produces a versioned workflow graph that the engine can diff against running instances, so you know before you deploy whether a change is safe for workflows already in flight.

The compiler is written in OCaml. About 38,000 lines: a hand-written parser, Hindley-Milner inference with an effect system bolted on (honestly, that part shows its seams), a middle-end that lowers to our graph IR, and backends that emit the IR plus generated TypeScript and Go bindings. About 9% of Cloud customers use Lantern today, and they write a lot of the bug reports.

## why OCaml

Because pattern matching over ASTs is the whole job and OCaml is very good at it; because the native compiler is fast enough that our CLI type-checks a 2,000-line project in under 300 ms; and because the person who started it had written one before. The downsides: tooling is thinner than in bigger ecosystems and the hiring pool is small. If you've written compilers in Haskell, Rust, Scala or F#, you'll be fine. If you already know OCaml, even better.

## what you'd work on

- **The effect system, properly.** Right now effects are tracked with a set of ad-hoc rules. We want a real row-polymorphic effect system, so library authors can write helpers that are generic over which effects they use.
- **Error messages.** Lantern's type errors are accurate and unloved. Users paste them into our forum asking what they mean. We'd like that to stop.
- **Incremental compilation and the language server.** Editor feedback in large projects lags. A query-based architecture is probably the answer; we'd like you to tell us whether it actually is.
- **Workflow versioning analysis.** The compiler can tell you "this change is unsafe for in-flight workflows" but not yet "here's the migration that would make it safe." That's the research-y bit.

You'll be the third person on the language team, with Rasmus (lead, Copenhagen) and Ifeoma (language server and tooling, Abuja). You'll also work closely with the engine team, because every IR change is a contract with them.

## what we're looking for

- You've worked on a real compiler, interpreter or type checker, professionally or as a serious open-source contributor
- You're comfortable in a functional language with a strong static type system
- You know type inference beyond the textbook: you've debugged a unification bug at midnight and lived
- You care about the people using the language, not only its semantics. Good diagnostics are a feature
- You can write a design doc that someone outside the team can follow

## nice to have

- Experience with algebraic effects, effect handlers or linear types
- Language server protocol work
- Interest in distributed systems; you'll pick up a lot of it here regardless

## the process

An intro call with Rasmus. A take-home where you fix a real (simplified) bug in a toy version of our checker, about three hours, paid at $350. A deep-dive on your solution and on one past project of your choosing. A conversation with our CTO about the roadmap. We try to wrap up within three weeks and will tell you where you stand after each step.`,
    },
    {
      key: "product-designer",
      title: "Product Designer",
      department: "Design",
      team: "Console",
      location: "Remote | Worldwide",
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "Global", currency: "USD", min: 120000, max: 145000 }], equity: true },
      body: `## hi, designer

Our users are backend engineers at 2am trying to work out why order #88213 has been stuck in "awaiting payment" for six hours. They don't want delight. They want to find the stuck workflow, see its event history, understand which retry failed and why, and fix it without making it worse. The Console is where they do that, and right now it's a perfectly functional set of tables built by engineers (us) with good intentions.

You'd be our second product designer, alongside Elif, who's been carrying all of design since 2024 and would like a peer to disagree with. You'd work with the Console team (four frontend engineers and a PM) and report to our Head of Product.

## things we'd like your help with

- **The workflow timeline.** A single workflow can have 50,000 events. We show them as a list. There has to be a better way to see where the time went, what retried, what's waiting on what.
- **Search across millions of executions.** Our query language is powerful and almost nobody uses it, because it's a text box that punishes typos. We want structured search that grows into the raw query.
- **Dangerous buttons.** Terminate, reset, bulk-signal. These can ruin someone's week. How do we make them safe without making them annoying?
- **The open-source UI.** Wickframe ships with a lighter web UI for self-hosters. It should feel like the same product, with fewer features, not a different one.

## you might be a fit if

- You've designed tools for developers, operators or other technical folks, and you enjoyed it
- You can read a stack trace, a JSON payload and a bit of code without flinching. You don't need to write production code
- You're comfortable in our design tool and you prototype interactions, not only static screens
- Your portfolio shows how you got to a design, including the parts you threw away
- You like dense interfaces done well more than empty space done beautifully

## working here as a designer

You'll join user calls every week; we have a standing list of about 60 Cloud customers who agreed to be bothered. You'll write your own short RFCs for bigger changes, the same way engineers do. Overlap with the Console team is roughly 14:00–18:00 UTC, so you can live anywhere that lets you be online for some of that.

Process: intro chat, a portfolio walkthrough with Elif and an engineer, a paid two-hour design exercise ($250) on a real Console problem, and a last talk with our Head of Product.`,
    },
    {
      key: "developer-advocate",
      title: "Developer Advocate",
      department: "Developer Relations",
      team: "DevRel",
      location: "Remote (Americas)",
      isRemote: true,
      workplaceType: "Remote",
      body: `## what this is

"Durable execution" is a phrase that makes sense the moment it clicks and sounds like marketing until then. Your job is to make it click for more people. Mostly that means building things with Wickframe in public and explaining honestly what was easy and what wasn't.

You'll be one of three advocates. The other two are in Berlin and Bengaluru, so you'd be covering the Americas time zones: meetups, conferences and the community forum during your working day.

## a typical month might include

- Writing one deep technical post, like "we moved a payment saga from a cron job and a status column to Wickframe, here's the diff and here's what broke"
- Building a sample app in TypeScript or Python that a real team could fork, and keeping the old ones from rotting
- One conference or meetup talk, in person or remote (we pay travel, and we don't want you on a plane more than once a month)
- Two or three live streams or recorded walkthroughs
- Reading every forum thread tagged "confused" and turning the patterns into doc fixes, SDK issues or blog posts
- Taking what you heard from users back to the SDK and Console teams, with evidence, and following up until something changes

## what we mean by honest

We don't want hype. If Wickframe is the wrong tool for something (low-latency request paths, simple fire-and-forget jobs, anything where a queue would do), say so in public. Developers trust people who tell them when not to use a thing, and we've won more users by writing "you probably don't need us for this" than by any launch post.

## you

- You've shipped backend software for a few years. You know what a retry storm is because you've caused one
- You write well and quickly, and you can show us things you've written
- You've spoken to a room, or a camera, and you'd like to do more of it
- You're fluent in at least one of TypeScript, Python or Go, and can read the others
- Spanish or Portuguese would be genuinely useful for the LATAM community, but it's not required

We don't measure this role by follower counts. We look at whether people who read your stuff go on to run a workflow, and whether the forum gets less confused over time.

Process: a chat, then you give us a 15-minute talk on anything technical you like (doesn't have to be about us), a writing sample review, and a last conversation with our Head of DevRel.`,
    },
    {
      key: "sre",
      title: "Site Reliability Engineer, Cloud",
      department: "Engineering",
      team: "Cloud Infrastructure",
      location: "Remote - Europe",
      isRemote: true,
      workplaceType: "Remote",
      compensation: {
        tiers: [
          { title: "US", currency: "USD", min: 150000, max: 180000 },
          { title: "UK", currency: "GBP", min: 95000, max: 115000 },
        ],
        equity: true,
      },
      body: `## the gist

Paperlantern Cloud runs a few thousand Wickframe clusters for customers, across three regions and two cloud providers, on Kubernetes, with our own operator doing most of the lifecycle work. Customers come to us precisely because they don't want to be paged about their workflow engine. So we get paged instead, and we'd like that to happen less.

This seat is in the European on-call rotation. Today that rotation is four people. With you it's five, which means a week on call every five weeks instead of every four, and more time for the project work that makes the pages go away.

## a note on the two pay bands

Yes, this is the one ad with two currencies, and yes, it contradicts our one-global-band rule. We employ UK staff through our own UK entity and pay them in pounds; the GBP band is the UK equivalent. Everyone else in Europe is hired on the USD band. We'd rather explain the wrinkle than hide it.

## what you'll actually do

- Be on call, and lead incident reviews that end with fixes rather than blame
- Own the cell architecture rollout: we're splitting big regional control planes into smaller cells so one bad deploy can't take out a whole region
- Make cluster upgrades boring. Today a Wickframe version upgrade across the fleet takes nine days of babysitting; we want it to take one, unattended
- Tune autoscaling for workloads that are spiky in weird ways (one customer schedules 2 million timers for midnight UTC on the first of every month)
- Tighten our SLOs and the alerting behind them. We have too many alerts and two of them matter

## our stack

Kubernetes, our Go operator, Terraform, PostgreSQL for metadata, Prometheus and Grafana, OpenTelemetry tracing end to end, and a growing pile of runbooks we'd love someone to delete by automating.

## we're looking for

- Several years running production infrastructure where the customers were other engineers and could tell when something was off
- Strong Kubernetes, including the parts that go wrong at scale: etcd pressure, noisy neighbours, node pool churn
- You write Go, or another language well enough to change an operator without fear
- Calm under incident, and good at writing up what happened afterwards
- You live in Europe (UK included), within UTC-1 to UTC+3, since the rotation covers European daytime and evenings

On-call is paid at a flat weekly stipend plus a per-page amount at night. Process: intro call, a systems conversation where we walk through a real outage from last year, a practical session debugging a broken cluster with one of the team, and a chat with our VP of Infrastructure.`,
    },
    {
      key: "staff-engineer-scheduler",
      title: "Staff Software Engineer, Scheduler",
      department: "Engineering",
      team: "Engine",
      location: "Remote",
      isRemote: true,
      workplaceType: "omit",
      compensation: { tiers: [{ title: "Global", currency: "USD", min: 190000, max: 230000 }], equity: true },
      body: `## context

The scheduler is the part of Wickframe that decides which task runs where and when. Every activity, every timer firing, every retry goes through it. It's written in Go, it's about four years old, and it's carried us from "a nice project" to clusters that dispatch 120,000 tasks a second. It's also the source of most of our hardest bugs, and of the two incidents last year that customers still mention.

We're looking for a staff engineer to own its next version. Not a rewrite (we've talked ourselves out of that twice), but a series of large, careful changes that get us to a scheduler we understand completely.

## what's wrong with it today

Being honest about the problems is the fastest way to tell you what the job is:

- **Hot partitions.** Task queues are sharded by a hash of the queue name. One customer with one enormous queue can saturate a single shard while the rest sit idle. We have a hack for this. It's a hack.
- **Timer wheels that drift.** Under heavy load, timers can fire up to several seconds late. For most workflows that's fine. For a payment deadline it isn't.
- **Fairness.** Multi-tenant Cloud clusters need per-namespace fairness. Today a noisy tenant can delay a quiet one; we mitigate it with rate limits, which is treating the symptom.
- **Matching latency.** The time from a task being ready to a worker picking it up has a p99 of 180 ms. We think 20 ms is achievable without heroics.
- **Nobody can hold it all in their head.** It grew by accretion. There's no single design doc that describes how it works today.

## what staff means here

We don't have a big staff-engineer ladder with a dozen expectations. In practice it means:

- You decide the technical direction for the scheduler, write it down, and get the engine team and the cloud team to agree to it (or tell you why not)
- You write a lot of the hard code yourself, especially early
- You make two or three other engineers noticeably better at this kind of work over a year
- You talk to big users directly when their problem is a scheduler problem, which is often
- You know when to stop: when "good enough for five years" beats "perfect"

You'd report to our CTO, Bartek, and work most closely with the four engineers on the engine team and with Joon on the storage team, because scheduler and storage are coupled in ways we're still discovering.

## the person we're imagining

- You've designed and run a distributed system that did scheduling, queueing, matching or placement at real scale, and you've been paged for it
- You're very strong in Go, or strong enough in another systems language that Go is a weekend
- You think in invariants and failure modes before you think in code
- You've led a large change across team boundaries without being anybody's manager
- You can write a design doc that a skeptical senior engineer reads to the end
- You're comfortable with formal-ish tools if they help: we have TLA+ specs for two subsystems and would like more

## a few logistics

We don't care where you live, as long as you can overlap about four hours with Europe or with the US East Coast (the engine team straddles both). The scheduler code is open source, so a lot of your work will be visible and reviewed in public, including by people at companies who'd like to hire you away. We're fine with that.

## how we hire for this

Intro call with Bartek. A system design conversation built around our actual hot-partition problem, not a hypothetical. A code review exercise on a real past pull request to the scheduler. A conversation with two engineers you'd work with daily. References, which we actually call. About four weeks; we know staff candidates have other things going on, so we'll move around your calendar.`,
    },
    {
      key: "docs-engineer",
      title: "Documentation Engineer",
      department: "Engineering",
      team: "Developer Experience",
      location: "Remote (Worldwide)",
      isRemote: true,
      workplaceType: "Remote",
      body: `## the situation

Our docs are the most visited thing we make. They're also, in places, wrong. Not dramatically wrong: wrong in the way docs get when four SDKs ship features on different schedules and the reference pages are written by whoever had time that Friday.

We want a documentation engineer: someone who writes, and who also builds the machinery that keeps docs correct. You'd sit in the developer experience team with two SDK engineers and our developer advocates.

## what you'd do

- Own the docs site end to end: information architecture, the build (static, Markdown and MDX, deployed from our public repository), search, versioning
- Make code samples testable. Every snippet on the site should compile and run in CI against the current SDK release. Today about 40% do
- Generate API references from source for all four SDKs, so they stop drifting from reality
- Write the conceptual guides yourself, especially the hard ones: determinism, versioning running workflows, idempotency of activities
- Review docs changes from outside contributors (we get 20–30 a month) kindly and quickly
- Watch the "was this page helpful" data and support tickets, and fix the pages that cause the most confusion first

## you're probably

- A writer who codes or an engineer who writes; we genuinely don't mind which way round
- Comfortable in at least two of Go, TypeScript, Python and Java, enough to write samples people copy-paste into production
- Someone who's maintained a docs site with a real build pipeline, not only written pages in a CMS
- Precise. You notice when a page says "workflow" and means "workflow execution"
- Able to explain a tricky concept in three paragraphs instead of ten

## why it's a good job

Docs are part of the product here, not an afterthought. Docs changes go through review like code, and a docs bug can block a release. You'd have real say over how a widely used open-source project explains itself.

We hire with an intro call, a paid editing exercise ($250) where you rewrite one of our weaker pages and fix its samples, a chat with the DX team, and a short conversation with our Head of Product.`,
    },
    {
      key: "solutions-architect",
      title: "Solutions Architect",
      department: "Go To Market",
      team: "Solutions",
      location: "Remote (US)",
      address: { country: "United States" },
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "Global", currency: "USD", min: 170000, max: 200000 }] },
      body: `## the role

When a company with a few hundred engineers evaluates Paperlantern Cloud, they usually already run Wickframe themselves, or they're comparing it with a homegrown system built on a queue, a cron table and a lot of hope. Either way, they have hard questions: how do we migrate 3 million in-flight workflows, what happens to our latency if a region fails, can we keep payloads inside our own network. You'd be the one answering them, with enough depth that their staff engineers believe you.

You'd be the fourth solutions architect, covering US accounts. You'll work alongside two account executives and report to our Head of Solutions, Dara.

## what the job looks like

- Run technical discovery and architecture sessions with prospects' platform and backend teams
- Build proofs of concept with them, in their code, usually over two to four weeks
- Design migrations from self-hosted Wickframe or other systems, including the dull bits like history export and namespace mapping
- Answer security and architecture reviews, alongside our security team
- Stay with the big accounts after signing, through the first production launch
- Feed what you learn back to product, especially the patterns where customers keep building the same workaround

## what we need

- Five or more years as a backend or platform engineer, and some time in a customer-facing technical role (solutions, sales engineering, consulting, or a lot of open-source user support)
- You know distributed systems well enough to whiteboard failure modes live, without slides
- Fluent in at least one of Go, Java, TypeScript or Python, and able to pair on customer code in the others
- Comfortable telling a prospect that what they want is a bad idea, and explaining why
- Based in the US, and fine travelling to customers roughly four or five times a quarter

## a thing about compensation

This role is salaried at the band above, with no commission and no quota. We think solutions architects should be trusted advisers, not closers, and paying them on deals makes that harder. You'll be measured on technical wins and how happy customers are six months after launch.

Interview steps: a call with Dara, a technical deep-dive with one of our engine engineers, a mock architecture session where we play a skeptical prospect, and a chat with an account executive you'd team with.`,
    },
    {
      key: "support-engineer",
      title: "Support Engineer (APAC hours)",
      department: "Customer",
      team: "Support",
      location: "Remote - APAC",
      address: { country: "Australia" },
      secondaryLocations: [
        { location: "Singapore", country: "Singapore" },
        { location: "Japan", country: "Japan" },
      ],
      isRemote: true,
      workplaceType: "Remote",
      body: `## the job

Our support team answers Cloud customers and, when we have time, the open-source community. Tickets are technical: a worker that stopped polling, a workflow that's non-deterministic on replay, a namespace that hit its rate limit during a product launch. The people asking are engineers, and they can tell in one reply whether you understand the problem.

We have six support engineers, all in Europe and the Americas. That leaves a gap between roughly 22:00 and 06:00 UTC where APAC customers wait for answers, and a few of them have told us so firmly. You'll be one of two people we're hiring to close that gap. You'd work your normal local daytime hours, Monday to Friday, from Australia, Singapore or Japan.

## what you'll do

- Own tickets from first reply to resolution, which often means reading customers' workflow histories, logs and code
- Reproduce bugs locally and write them up so an engineer can fix them without asking a single follow-up question
- Join incident calls for APAC-region customers and keep them updated while engineering works the problem
- Write and update knowledge-base articles for anything you answer more than twice
- Share an on-call rota for urgent tickets on APAC weekends, about one weekend in six, paid separately

## you'd fit if

- You've done technical support, SRE or backend development, and you're good at debugging other people's systems
- You can read Go, TypeScript or Python comfortably, and write small reproductions in at least one
- You know your way around Kubernetes and the basics of distributed systems: timeouts, retries, idempotency, at-least-once delivery
- You write clear, kind English under pressure
- Japanese is a real plus; a growing share of our APAC customers prefer it

## the team

You'll report to Priyanka, who leads support from Amsterdam and keeps her mornings free for APAC. In your first month you'll work tickets shadowed by someone in Europe overlapping your afternoon; after that you'll own the APAC queue with your teammate and hand over in writing at the end of each day.

Process: a call with Priyanka, a written exercise where you answer three real (anonymised) tickets, a debugging session with a support engineer, and a final chat with our VP of Customer.`,
    },
    {
      key: "head-of-finance",
      title: "Head of Finance",
      department: "G&A",
      team: "Finance",
      location: "Remote (Americas)",
      isRemote: true,
      workplaceType: "Remote",
      body: `## where we are

We're a remote company of about 80 people, employed in 25 countries through a mix of our own entities (US, UK, Canada, Germany) and an employer of record for everyone else. Revenue comes from Paperlantern Cloud, billed on usage, monthly, plus a handful of annual enterprise contracts with committed spend. We raised a Series B last spring. Our finance function is currently a very capable senior accountant, Lucía, an outsourced bookkeeping firm, and our CEO doing the parts nobody else is doing. That last part needs to stop.

## what we need from you

You'd be our first finance leader, reporting to the CEO and working closely with the board. Concretely, in your first year:

- Build a monthly close that finishes in ten working days, then in five
- Own the operating model and the forecast; make usage-based revenue predictable enough that we can plan hiring against it
- Get revenue recognition right for usage billing with committed minimums and rollover credits, and get our auditors comfortable with it
- Run payroll and compliance across our entities and the EOR, with the people team
- Sort out sales tax and VAT on a product sold globally by usage, which we've been handling, let's say, optimistically
- Set up spend controls that don't make engineers file a ticket to buy a $30 tool
- Prepare us for the next fundraise, whenever that is, so diligence takes weeks, not months

You'd hire one or two people over time, but not on day one. We'd rather you understand what's broken first.

## you

- Eight or more years in finance, with some of it as the most senior finance person at a venture-backed software company
- Real experience with usage-based or consumption billing; seat-based SaaS alone isn't quite the same thing
- Multi-entity, multi-currency accounting that you've run, not just reviewed
- Comfortable in a company that decides things in writing. You'll write memos, and the engineers will read them and ask questions
- Based in the Americas, roughly UTC-3 to UTC-8, so you overlap with both our CEO and our US entity

We'd also love it if you don't mind explaining finance to technical people without condescension. Our engineers are curious about how the company works, and we like them that way.

## the process

A conversation with our CEO, then one with our board's audit committee chair, a working session on our actual (sanitised) model, and conversations with Lucía and with our Head of People. Before any of that, we're happy to send a short note on our numbers so you can decide whether it's worth your time.`,
    },
    {
      key: "senior-frontend",
      title: "Senior Frontend Engineer, Console",
      department: "Engineering",
      team: "Console",
      location: "Remote (UK)",
      address: { country: "United Kingdom" },
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "Global", currency: "USD", min: 140000, max: 170000 }], equity: true },
      body: `## about the Console

The Console is the web app where Paperlantern Cloud customers watch, search and poke at their workflows. It's React and TypeScript, it talks to our backend over gRPC-web, and on a busy namespace it has to deal with millions of executions and event histories tens of thousands of entries long. Most of our frontend problems are data problems wearing a UI costume.

The Console team is four frontend engineers, a PM and (from next quarter) a second product designer. Most of the team works UK hours, which is why this role is UK-based too.

## what you'll be working on

- Rendering huge event histories without freezing the tab. We virtualise lists today; the timeline view the designers want will need canvas or WebGL, and we'd like your opinion on which
- Live updates: streaming changes into views without them jumping around under the user's cursor
- A rewrite of our query builder, which compiles to Wickframe's visibility query language and currently lets you write things that 500 on the server
- Shared components with the lighter open-source UI that ships with Wickframe, so self-hosters get the same quality as Cloud users
- Performance budgets in CI, so the bundle stops growing 4% every month

## the person we're after

- Several years of building complex web applications in TypeScript and React, ideally data-heavy ones: dashboards, observability tools, admin consoles, trading screens
- You've profiled and fixed real performance problems and can talk about the numbers before and after
- Solid on accessibility and keyboard navigation; our users live on their keyboards
- You like working closely with designers and will push back when a design will be slow
- Comfortable reading backend code, and happy to change a Go API endpoint when it's the easiest fix

## how we work

You'll overlap with the team from about 09:00 to 17:00 UK time, with one sync meeting a week and the rest in pull requests, RFCs and threads. We release the Console several times a day behind feature flags. Everyone on the team takes a turn on frontend triage for a week each month (daytime only, no pages).

Interview: a chat with the team lead, Naoise; a pairing session on a small Console feature in a sandbox of our real codebase; a conversation about a frontend project you're proud of; and a talk with our Head of Product.`,
    },
    {
      key: "community-intern",
      title: "Open Source Community Intern",
      department: "Developer Relations",
      team: "Community",
      employmentType: "Intern",
      location: "Remote (Worldwide)",
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "Global", currency: "USD", min: 3500, max: 3500, interval: "1 MONTH" }] },
      body: `## what's this

A six-month paid internship helping run the Wickframe open-source community: the forum, the issue tracker, our monthly contributor call and the "good first issue" pipeline. It's $3,500 a month wherever you are, 30 hours a week, flexible on which ones.

## what you'd do

- Triage new issues: label them, ask for reproductions, close the duplicates politely
- Keep the good-first-issue list stocked and help first-time contributors get their pull request merged
- Help run the contributor call and write up its notes

No work experience needed. You do need enough programming to read a bug report and follow a stack trace, and friendly, clear English. Students and career-changers welcome. You'll be mentored by Kalani on the DevRel team, with a 30-minute check-in twice a week.`,
    },
    {
      key: "people-partner",
      title: "People Partner",
      department: "People",
      team: "People Team",
      location: "Remote (Worldwide)",
      isRemote: true,
      workplaceType: "Remote",
      body: `## the setup

Being fully remote across 25 countries means our people questions are rarely simple. Parental leave rules differ in Brazil and Poland. A performance conversation has to work across a nine-hour time difference and two first languages. A manager in Nairobi and a report in Vancouver need to build trust without ever sharing a room for more than a week a year.

Our people team is three: Ngozi (Head of People), Sam (recruiting) and Hana (people operations). You'd be the first people partner, working with managers across engineering, go-to-market and G&A.

## what you'd own

- Being the go-to for our 14 managers: coaching them through hard conversations, underperformance, team changes and the occasional conflict
- Running our twice-yearly performance cycle, and making it lighter. Right now it produces a lot of documents and not enough honest feedback
- Our levelling framework and promotions, including keeping our one-global-band pay system consistent as we grow
- Employee relations cases, start to finish, with our EOR providers and local counsel where needed
- Onboarding, which today is a long checklist and a hope; we'd like new people productive and connected within their first month
- Looking at what our engagement survey actually says, and doing something about it

## you probably have

- Five or more years as a people partner, HR business partner or similar, ideally at a tech company of 50–500 people
- Hands-on experience with distributed teams across several countries; you know an EOR's limits
- Judgement on employment matters across jurisdictions, and the sense to call counsel when the answer isn't obvious
- A written style that's clear and warm. Most of your work here will be async: docs, threads, written feedback
- Comfort working with engineers who will politely ask you for the data behind any policy

## logistics

You can be anywhere, but you'll need to overlap at least three hours with both Europe and the Americas on most days; people in Europe or on the US East Coast usually find that easiest.

Interview steps: a call with Ngozi, a working session where you help a (role-played) manager handle a tricky situation, conversations with two managers you'd support, and a final chat with our CEO.`,
    },
  ],
};
