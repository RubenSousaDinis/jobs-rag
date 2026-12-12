// Brindlewood: invented. US virtual physical therapy through employers and health plans, Denver.
import type { CompanySpec } from "../types";

const denver = { locality: "Denver", region: "Colorado", country: "United States" };
const us = { country: "United States" };

export const brindlewood: CompanySpec = {
  slug: "brindlewood",
  urlSegment: "brindlewood",
  style: { headings: "bold", boldInHeadings: false, lists: "li-p", paragraphAttr: true, spacer: true },
  about: `## About Brindlewood

Brindlewood is a virtual physical therapy practice. Our licensed physical therapists see patients over secure video, build exercise programs that patients follow in our app, and check in between visits by message. Patients reach us through their employer or their health plan, usually pay nothing out of pocket, and can have a first visit within 48 hours instead of waiting three weeks for a clinic slot.

We are headquartered in Denver, Colorado, and we are about 180 people: roughly half clinicians, half the engineers, care staff, analysts and operators who support them. Last month we treated a little over 9,000 patients in 31 states.

We hold ourselves to two promises. Patients first: every decision is tested against whether it helps someone move with less pain. And clinicians are not a throughput number: our therapists carry capped caseloads, get protected documentation time, and are never measured on visit quotas.`,
  benefits: `## Benefits and wellbeing

- Medical, dental and vision coverage, with Brindlewood paying 90% of premiums for you and 75% for your dependents
- A 401(k) with a 4% match, vested from your first paycheck
- 20 days of paid time off, 10 company holidays, and the office closed between December 24 and January 1
- $1,000 a year for continuing education, with paid time to attend; license renewal fees covered for every clinician
- 12 weeks of fully paid parental leave for every parent, however your family grows
- A $75 monthly wellness stipend, and a home office allowance if you work remotely

Part-time and PRN colleagues receive prorated paid time off and the education budget; ask your recruiter for the details that apply to you. Brindlewood is an equal opportunity employer, and we provide reasonable accommodations at every step of hiring. Tell us what you need and we will arrange it.`,
  jobs: [
    {
      key: "pt-telehealth",
      title: "Physical Therapist (Telehealth)",
      department: "Clinical",
      team: "Physical Therapy",
      location: "Remote",
      address: us,
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "Hourly", currency: "USD", min: 48, max: 58, interval: "1 HOUR" }] },
      body: `## The work

Most of our patients come to us in the weeks after something has knocked them off their feet. A total knee replacement in March. An ACL reconstruction after a pickup basketball game. A wrist fracture from a fall on an icy parking lot, a rotator cuff repair, a lumbar fusion, a rear-end collision that left someone unable to turn their head to check a blind spot. They are home, they are sore, and they want their ordinary life back: the stairs to the bedroom, the walk to the mailbox, lifting a toddler, a full shift on their feet.

As a Brindlewood physical therapist you guide that return from the patient's own living room. You assess range of motion, strength, gait and balance over video, using the camera angles and simple measuring techniques our clinical team has validated. You build a home exercise program in our app, adjust it as the patient progresses, and use messaging to answer the small questions that would otherwise wait a week ("Is it normal that it clicks?"). When something is outside what telehealth can safely handle, you refer the patient back to their surgeon or to in-person care, and nobody will second-guess you for it.

## What a typical week looks like

- Around 28 scheduled video visits of 30 to 45 minutes, on a schedule you set in advance in four-hour blocks between 7 a.m. and 7 p.m. in your time zone
- A capped panel of active patients, never more than 70, so you know each person's story
- Five hours of protected documentation and messaging time built into the week, not squeezed between visits
- A weekly case review with four or five peers and a senior clinician, where the hard cases get discussed openly
- Clear protocols for post-operative patients, written with the orthopedic surgeons who refer to us, with room for your clinical judgment inside them

## Who you are

- A licensed physical therapist (PT or DPT) with an active, unrestricted license in **Colorado, Utah or Arizona**; holding more than one is a plus, and we pay for additional state licenses and compact privileges once you join
- At least two years of outpatient orthopedic practice after licensure; experience with post-surgical patients is what matters most
- Comfortable on camera and good at coaching movement with words alone, because you will not have your hands on anyone
- Organized with documentation, and happy to work in a system that asks for structured notes so outcomes can be measured honestly
- You live in the United States. This is a fully remote role, but we cannot employ clinicians based outside the US

Board certification in orthopedics (OCS) or sports (SCS) is welcome but not required. So is prior telehealth experience: most of our therapists had none when they started, and our four-week onboarding covers it, including two weeks of shadowing before you see a patient on your own.

## How we measure good care

We track function, not visit counts. Every patient completes a short validated questionnaire at intake, every two weeks, and at discharge, and our median patient reports a 46% improvement in function by the end of their plan of care. You will see your own patients' scores alongside the practice average. We use them to learn, not to rank therapists against each other.

## Tools and setup

We send you a laptop, a second monitor, a ring light and a good headset in your first week. Visits run inside our own clinical platform: video, scheduling, notes and the exercise library live in one place, built by an engineering team that sits in on clinical meetings. You will need a quiet, private room with a door that closes and a reliable broadband connection.

## Pay and schedule

This is a W-2, full-time hourly position paying $48 to $58 per hour, depending on experience and certifications, with a target of 36 to 40 paid hours a week. Documentation time is paid time. Full benefits apply from your first day.

## Hiring process

A 20-minute call with our clinical recruiter, a 45-minute conversation with a clinical lead that includes a short mock video visit (we play the patient), and a final conversation with our Director of Physical Therapy, Dana. We check licensure and references before we make an offer, and we try to finish within two weeks.`,
    },
    {
      key: "pt-telehealth-prn",
      title: "Physical Therapist, PRN (Evenings & Weekends)",
      department: "Clinical",
      team: "Physical Therapy",
      employmentType: "PartTime",
      location: "Remote",
      address: us,
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "PRN hourly", currency: "USD", min: 52, max: 62, interval: "1 HOUR" }] },
      body: `## Why we need you

Plenty of our patients can't do a 2 p.m. appointment. The warehouse supervisor with a new hip works until six. The nurse who broke her ankle stepping off a curb works three twelves and is free on Saturday morning. The father of three who had his meniscus repaired only has an hour once the kids are in bed. When the only open visit is at an inconvenient time, people skip it, and the gains they made in the first weeks after surgery quietly slip away.

Our PRN therapists fill that gap. You take video visits on weekday evenings and on weekends, helping people regain the motion and strength they lost to an operation or an accident, without leaving their homes.

## The shape of the role

- Pick up evening blocks (5 to 9 p.m. in your time zone) and weekend blocks (8 a.m. to 4 p.m.) at least two weeks in advance through our scheduling tool
- Commit to a minimum of eight hours a week, averaged over a month; most PRN therapists work 10 to 16
- See a mix of follow-up visits for patients already under a primary therapist, plus some first evaluations
- Write notes that hand a patient back to their primary therapist cleanly, so Monday morning starts with full context
- Join one paid case review a month with the full-time team, by video, at a time chosen to suit PRN schedules

## What we ask for

You hold an active PT license in Colorado, Utah or Arizona, and you live in the US. You have at least three years of outpatient practice, much of it with orthopedic or post-surgical caseloads, because evening visits come with less backup than weekday ones and we want you confident working on your own. A senior clinician is always on call by phone during your shift for anything urgent.

Plenty of our PRN team also hold a full-time clinic job and want something flexible on top. That's fine with us, as long as your schedule leaves you rested. We'd rather you take fewer blocks than see patients exhausted.

## Pay

$52 to $62 per hour, paid for visit time and documentation alike, with a $4 per hour differential on Sundays and federal holidays. As a part-time employee you are eligible for our 401(k) match and prorated time off, and medical coverage once you average 30 hours a week over a quarter. Equipment ships to you before your first shift.

## Getting started

After a phone screen and a clinical interview, you'll complete a paid onboarding of about 12 hours over two weeks, including shadowing three evening visits. Most PRN therapists see their first patient within a month of applying.`,
    },
    {
      key: "clinical-product-specialist",
      title: "Clinical Product Specialist",
      department: "Product",
      team: "Clinical Product",
      location: "Denver, CO",
      address: denver,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Denver", currency: "USD", min: 85000, max: 105000 }] },
      body: `## Bring your bedside experience to the product

Our software is used all day by clinicians, and it works best when people who have done clinical work help design it. We are looking for a licensed clinician who wants to step away from direct patient care and into software, without leaving patients behind.

You do not need to be a physical therapist. We would be just as glad to hear from a registered nurse (RN), an occupational therapist or a physician assistant. What matters is that you have spent at least four years caring for patients, you know what bad software does to a shift, and you are curious about how products get built.

## What you'll own

- Sit with our product managers and designers as the clinical voice in planning, from the first sketch of a feature to the release notes
- Turn clinical workflows into clear requirements: how a therapist triages a message about swelling, what a discharge summary must contain, which questions belong at intake
- Review every change to clinical content and safety logic in the app, including the red-flag symptom checks that tell a patient to call 911 or their surgeon
- Run usability sessions with our therapists and with patients, and write up what you learned in plain language
- Train clinicians on new features and gather their feedback after each release
- Keep our clinical safety log and work with our Medical Director when something needs escalation

## What you bring

- An active, unrestricted clinical license: RN, PT, OT, PA or similar
- Four or more years of hands-on patient care in a hospital, clinic or home health setting
- Clear writing; you can explain a clinical risk to an engineer without jargon
- Comfort with ambiguity and with saying "I don't know yet, let me find out"
- No coding is required. If you have built a spreadsheet tracker for your unit or served on an EHR rollout committee, tell us about it

## Where and how

The role is hybrid: you'll be in our Denver office in LoDo on Tuesdays and Wednesdays, when the product team is together, and work from home the rest of the week. You will report to our Head of Product, Marcus, who spent ten years as an emergency department nurse before he moved into product.

We pay $85,000 to $105,000 depending on experience, and we will support you to keep your license active: renewal fees, CE time, and up to four hours a month of per diem clinical work if you want to stay hands-on.`,
    },
    {
      key: "integrations-engineer",
      title: "Integrations Engineer, EHR",
      department: "Engineering",
      team: "Integrations",
      location: "Remote",
      address: us,
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "US", currency: "USD", min: 140000, max: 165000 }], equity: true },
      body: `## The problem

A surgeon in Phoenix finishes a knee replacement, and three days later the patient should already have a Brindlewood therapist. That only happens if the referral reaches us quickly and correctly, and if our notes flow back into the surgeon's record so they can see how their patient is doing without logging into yet another portal.

Today about 60% of our referrals still arrive by fax. We want that under 10% by the end of next year. You will be one of three engineers on the Integrations team, building and running the connections between Brindlewood and the electronic health records of hospital systems, orthopedic groups and health plans.

## What you'll build

- Inbound HL7 v2 feeds from partner hospitals: ADT messages to know when a patient is discharged, ORM and REF messages for orders and referrals, and the long tail of site-specific Z-segments that every hospital seems to invent
- Outbound ORU and MDM messages so progress notes and discharge summaries land in the referring physician's inbox
- FHIR R4 APIs, both as a client of health system endpoints (Patient, Encounter, ServiceRequest, DocumentReference) and as a server for partners who want to pull outcomes from us
- SMART on FHIR launch so a clinician can open a patient's Brindlewood chart from inside their own EHR
- Patient matching that is careful about false merges, because two people with the same name and birthday really do exist
- Monitoring, replay and alerting for every interface, so a silent feed is noticed within minutes rather than when a surgeon calls

## How we work

We write services in Go and TypeScript, store data in PostgreSQL, and move messages through Kafka. Interfaces run on Kubernetes in a HIPAA-eligible environment at a major cloud provider. Each new hospital connection is a small project with a named partner contact, a test environment, a validation checklist reviewed by a clinician, and a go-live day that someone on the team watches closely.

We are deliberate about on-call. The team shares a one-week rotation roughly every three weeks, pages are rare (four last quarter), and anyone paged at night starts late the next day.

## You'll do well here if

- You have three or more years of backend engineering, and at least one of them working with healthcare data standards in production
- You have parsed, mapped and debugged HL7 v2 messages, and you know that the specification and a hospital's actual feed are two different documents
- You have used FHIR APIs, ideally against more than one vendor's implementation
- You care about correctness in a domain where a mismatched patient record is a safety event, not just a bug
- You are comfortable on a call with a hospital's interface analyst, working through a mapping spreadsheet line by line
- You live in the United States; the role is remote, with team gatherings in Denver twice a year

## Nice to have

- Experience with X12 eligibility transactions or with prior authorization workflows
- Familiarity with IHE profiles or with Direct secure messaging
- A background in clinical work or a past job inside a hospital IT department
- Opinions about terminology mapping, such as when a local procedure code deserves its own concept and when it should collapse into a standard one

## Compensation and process

The base salary range is $140,000 to $165,000, plus stock options. The process: a call with the engineering manager, Priya; a practical session where we give you a real (de-identified) HL7 v2 message and a mapping problem and talk through it together; a system design conversation about a referral pipeline; and a values conversation with a clinician and an engineer. No take-home and no whiteboard puzzles. If you have built an interface you are proud of, bring the war stories; we enjoy those conversations more than any algorithm question.`,
    },
    {
      key: "care-coordinator",
      title: "Care Coordinator",
      department: "Care Operations",
      team: "Care Team",
      location: "Denver, CO",
      address: denver,
      isRemote: false,
      workplaceType: "OnSite",
      body: `## About the role

Care coordinators make sure that every patient referred to Brindlewood actually starts care, and that nobody falls through the cracks between visits. You will call new patients to welcome them and book a first visit, chase missing referral paperwork with physician offices, flag patients who have gone quiet for more than a week, and help therapists arrange in-person follow-up when it's needed.

This is a full-time, on-site role in our Denver office, Monday to Friday, with shifts of 8 a.m. to 4:30 p.m. or 10:30 a.m. to 7 p.m. Mountain Time. Pay is $22 to $26 an hour.

## You might be right for this if

- You have a year or more in a medical office, clinic front desk or patient scheduling role
- You are warm on the phone and calm when a caller is frustrated
- You keep careful records and understand why patient privacy matters
- A medical assistant certificate or fluent Spanish is a real plus`,
    },
    {
      key: "employer-sales-director",
      title: "Director, Employer Partnerships",
      department: "Go To Market",
      team: "Employer Sales",
      location: "Remote",
      address: us,
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "OTE", currency: "USD", min: 190000, max: 240000, ote: true }], commission: true },
      body: `## The opportunity

Musculoskeletal pain is one of the three largest line items in almost every self-insured employer's health spend, and most of that money goes to care that starts too late. Brindlewood gives employees a physical therapist within two days, and we can show employers what changed: fewer imaging referrals, fewer surgeries, people back at work sooner.

We are hiring a Director of Employer Partnerships to win new employer clients with 2,000 to 25,000 employees. You will carry a quota, own your deals from first meeting to signature, and help shape how we sell as the team grows from three people to eight next year.

## What you will do

- Build and run a pipeline of self-insured employers, mostly in manufacturing, logistics, retail and public sector, where physical work makes our program matter most
- Partner with benefits consultants and brokers, who influence most decisions in this market; you'll know the regional practice leaders by name within a year
- Lead the full cycle: discovery with HR and benefits leaders, clinical and outcomes presentations alongside our clinical team, pricing, security review and contracting
- Work with our analytics team to build return-on-investment cases from a prospect's own claims data
- Hand clients over to our account management team with a clear launch plan and stay involved through the first renewal
- Report forecast honestly every week, including the deals you are less sure about

## What we're looking for

- Seven or more years selling health benefits or digital health solutions to employers, with a record of closing six-figure annual contracts
- Relationships with benefits consultants at national or large regional firms
- Comfort talking about clinical outcomes and claims data without overstating them; we never promise savings we cannot show
- A history of selling into long cycles, typically six to nine months tied to open enrollment
- You live in the United States, and you can travel about 30% of the time for client meetings and industry conferences

## Compensation

On-target earnings of $190,000 to $240,000, split evenly between base salary and uncapped commission, paid monthly on booked annual contract value. Your first two quarters include a ramped quota and a guaranteed portion of commission.

## How we hire

An introductory call with our VP of Sales, Andre; a deep dive on a deal you closed and one you lost; a 30-minute mock first meeting with two of our team playing a benefits manager and her broker; and conversations with our CEO and our Chief Clinical Officer.`,
    },
    {
      key: "senior-data-analyst-outcomes",
      title: "Senior Data Analyst, Clinical Outcomes",
      department: "Data",
      team: "Outcomes",
      location: "Remote",
      address: us,
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "US", currency: "USD", min: 115000, max: 135000 }] },
      body: `## Why this role exists

When an employer or health plan asks whether Brindlewood works, our answer has to stand up to a skeptical actuary. Our outcomes team of three analysts and a clinical research lead produces those answers: function and pain scores over time, adherence, discharge rates, and the comparison with what would have happened without us.

We need a senior analyst to own the outcomes data model and the reporting we send to partners, and to raise the methodological bar of everything we publish.

## The data

Patient-reported outcomes come from validated instruments (the Oswestry Disability Index for low back pain, KOOS and HOOS for knees and hips, the Neck Disability Index, a numeric pain scale) collected in our app. They reach the warehouse as FHIR resources: QuestionnaireResponse for the raw answers, Observation for the scored results, linked to Encounter and EpisodeOfCare. Claims data from partner health plans arrives in quarterly files with plenty of quirks. Visit, message and exercise-completion events come from our own product.

We model in SQL with dbt on a cloud data warehouse, analyse in Python, and publish internal dashboards in Apache Superset.

## Your responsibilities

- Own the dbt models that turn raw FHIR resources into clean episodes of care with baseline, interim and discharge scores
- Define and document our core outcome metrics, including how we handle patients who drop out before discharge, so no one can accuse us of counting only the successes
- Build the quarterly outcomes report each of our 40 largest partners receives, and walk their analysts through it when they ask
- Partner with our clinical research lead on matched-cohort studies using claims data, and on the occasional peer-reviewed paper
- Review the work of two analysts and help set standards for testing and documentation

## About you

- Five or more years in analytics, with at least two working on healthcare data: claims, clinical records or patient-reported outcomes
- Excellent SQL, solid Python, and real experience with dbt or a similar modelling tool
- A working understanding of selection bias, missing data and regression to the mean, and the judgment to explain them to a non-technical buyer
- Familiarity with FHIR resource structure, or the willingness to learn it in your first month
- You live in the United States and can attend a team week in Denver once a year

The salary range is $115,000 to $135,000. You'll report to our Director of Analytics, Hannah.`,
    },
    {
      key: "ios-engineer",
      title: "iOS Engineer",
      department: "Engineering",
      team: "Patient App",
      location: "Remote",
      address: us,
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "US", currency: "USD", min: 135000, max: 160000 }], equity: true },
      body: `## Your patients are the users

Our patient app is where the real work of physical therapy happens between visits. A patient opens it at 6:45 a.m. before work, watches a 40-second demo of a bridge exercise, does three sets of twelve, and logs how it felt. If the video stalls or the timer resets, they give up, and their therapist sees the gap a week later. About 70% of our patients use the iPhone app, many of them over 55 and not at all interested in technology for its own sake.

We are hiring an iOS engineer to join the Patient App team: two iOS engineers, two Android engineers, a backend engineer, a designer and a product manager.

## What you'll work on this year

- A rebuilt exercise player with offline support, so a patient in a basement gym with no signal still gets their session
- Camera-based repetition counting for a handful of simple exercises, with a physical therapist validating every model before it reaches patients
- Larger type, clearer contrast and full voice control support, tested with real patients in their seventies
- Video visit reliability on weak home connections, together with the team that owns our video stack
- Moving the remaining older screens to a modern declarative architecture, one screen at a time and never in a big-bang rewrite

## What we look for

- Three or more years building and shipping iOS apps in Swift
- Strong instincts for performance, memory and battery on older devices; our patients do not all have this year's phone
- Experience with video playback or capture, or with on-device machine learning, is a plus
- Care for privacy: you understand why we never log health information to analytics, and you will catch it in code review when someone does
- You live in the United States; the team is spread across four time zones and overlaps from 10 a.m. to 3 p.m. Mountain Time

## The details

Base salary of $135,000 to $160,000 plus stock options. Our interview loop is a conversation with the engineering manager, a pairing session in a small sample project we send in advance, a product conversation with our designer, and a final chat with our CTO.`,
    },
    {
      key: "medical-director",
      title: "Medical Director (Part-time)",
      department: "Clinical",
      team: "Clinical Leadership",
      employmentType: "PartTime",
      location: "Remote",
      address: us,
      isRemote: true,
      workplaceType: "Remote",
      body: `## Overview

Brindlewood is looking for a part-time Medical Director to provide physician oversight of our physical therapy practice. Our therapists practice independently under direct-access rules in most of the states we serve, but a physician's judgment matters at the edges: when a patient's symptoms suggest something more serious than mechanical pain, when a referral partner asks how we screen for red flags, when a health plan wants a physician signature on our clinical policies.

The role is about 12 to 16 hours a week, flexible, fully remote within the United States, reporting to our Chief Clinical Officer, Rebecca, a DPT with twenty years of practice.

## Responsibilities

- Review and approve our clinical protocols, red-flag screening criteria and escalation pathways at least annually and whenever they change
- Be available by phone to our senior therapists for urgent consultation during business hours, with a backup physician arranged for your time off
- Chair the monthly clinical quality committee: adverse events, complaints, near-misses and the lessons we take from them
- Advise on payer contracting and credentialing where physician involvement is required
- Represent Brindlewood with referring orthopedic surgeons and primary care groups, and occasionally on webinars or at conferences
- Contribute to the design of new clinical programs, such as pre-surgical conditioning and pelvic health

## Qualifications

- MD or DO with board certification in physical medicine and rehabilitation, orthopedic surgery, sports medicine or family medicine with a musculoskeletal focus
- An active, unrestricted medical license in at least one US state, and willingness to obtain additional licenses with our support
- At least eight years of clinical practice, some of it in a leadership or quality role
- A genuine belief that physical therapists are skilled clinicians in their own right, and a collaborative rather than supervisory instinct
- Experience with telehealth, utilization review or digital health is valuable but not required
- You live in the United States

## Compensation

This is a part-time W-2 role. Compensation is set as an annual stipend agreed with the candidate based on hours and experience, and includes malpractice coverage for your work with us. Part-time employees receive the benefits described below on a prorated basis.`,
    },
    {
      key: "revenue-cycle-analyst",
      title: "Revenue Cycle Analyst",
      department: "Finance",
      team: "Revenue Cycle",
      location: "Denver, CO",
      address: denver,
      isRemote: false,
      workplaceType: "OnSite",
      body: `## What this team does

About a third of Brindlewood's revenue comes from billing health plans visit by visit, the rest from employer contracts. The visit-by-visit side is where money quietly leaks: a missing modifier, an expired authorization, a remittance that pays $11 less than the contract says. Our revenue cycle team of four keeps that leak small. Last year we got our first-pass claim acceptance rate from 88% to 96%; we'd like to reach 98%.

## In this role you will

- Analyze denials by payer, reason code and CPT code (97110, 97140, 97161 to 97164 and the rest of the therapy family) and find the root cause, not just the fix for one claim
- Reconcile 835 remittance files against expected reimbursement under each payer contract, and chase underpayments
- Maintain our fee schedules and payer rules in the billing system, working with engineering when a rule needs to be built into the product
- Prepare the monthly revenue cycle report: days in A/R, denial rate, net collection rate, aging buckets
- Work with clinical leads when documentation is the cause of a denial, and help write training that prevents the next one
- Support audits by health plans and keep our records organized for them

## What you need

- Two or more years in medical billing, coding or revenue cycle analysis, ideally in outpatient therapy or another visit-based specialty
- Familiarity with CMS-1500 claims, 837 and 835 transactions, and how commercial, Medicare and Medicaid payers differ
- Strong spreadsheet skills; SQL is a plus and we will help you learn it if you are interested
- A CPC or CPB certification is welcome

## Practical details

This is an on-site role in our Denver office, five days a week, alongside the rest of the finance and care operations teams. Salary is $65,000 to $78,000, and you'll report to Luis, our Revenue Cycle Manager. Your first month is spent learning our payer mix and sitting with a coordinator, a therapist and an engineer so you see how a claim is born before you start fixing the ones that die.`,
    },
    {
      key: "patient-support",
      title: "Patient Support Representative",
      department: "Care Operations",
      team: "Patient Support",
      location: "Denver, CO",
      address: denver,
      isRemote: false,
      workplaceType: "OnSite",
      body: `## The job

When a patient can't log in, can't hear their therapist, or has a question about a bill, they reach our Patient Support team by phone, chat or email. You'll solve the problem if you can and route it to the right person if you can't, always in plain, kind language.

Expect around 50 conversations a day. About half are technical (passwords, camera permissions, app updates), a quarter are scheduling, and the rest cover coverage questions and everything else.

## The basics

- On-site in our Denver office, full-time, with one Saturday shift a month
- $19 to $23 an hour, plus a $1.50 per hour differential for Spanish-speaking representatives
- Six months of customer service experience in any field; healthcare is a bonus, not a requirement
- Patience with people who are in pain and short on time
- Paid training for your first two weeks, with a buddy for the month after`,
    },
    {
      key: "compliance-privacy",
      title: "Privacy & Compliance Manager",
      department: "Legal",
      team: "Compliance",
      location: "Remote",
      address: us,
      isRemote: true,
      workplaceType: "Remote",
      body: `## Why this matters

Our patients trust us with their health information, their addresses, and video of the inside of their homes. Our employer partners trust us not to share any of it with them. Keeping both promises is a daily discipline, not a policy binder, and we are hiring our first dedicated Privacy & Compliance Manager to own it.

You'll be our HIPAA Privacy Officer and work closely with our Security Officer, who leads the engineering side of security. You'll report to our General Counsel.

## What you'll be responsible for

- Running our HIPAA privacy program: policies, workforce training, access reviews, and the annual risk assessment
- Handling patient rights requests (access, amendment, accounting of disclosures) within the required timelines
- Investigating privacy incidents and deciding, with counsel, whether they are reportable breaches
- Reviewing business associate agreements with vendors and partners, and keeping an inventory of every vendor that touches patient data
- Keeping track of state telehealth, licensure-adjacent and consumer health privacy laws, which change several times a year across our 31 states
- Making sure employer reporting stays aggregated and de-identified, with no individual employee ever identifiable to their employer
- Advising product and engineering early, during design reviews, so privacy is built in rather than bolted on

## What we're looking for

- Five or more years in healthcare privacy or compliance, at a provider, health plan or digital health company
- Deep working knowledge of HIPAA, including the Privacy, Security and Breach Notification Rules, plus 42 CFR Part 2 awareness
- A CHPC, CHC or CIPP/US certification is preferred
- Experience with a multi-state telehealth or virtual care practice is a strong plus
- Judgment and a practical streak: you can tell a high risk from a theoretical one, and you explain your reasoning to engineers in their language
- You live in the United States

## Logistics

The role is remote, with a visit to Denver each quarter for our leadership offsite. Compensation is competitive and discussed openly in the first call. The hiring process involves three conversations and a short written exercise reviewing a mock privacy incident.`,
    },
  ],
};
