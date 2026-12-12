// Quillon: invented. Clinical-skills learning for nursing and midwifery students, remote-first, Edinburgh.
import type { CompanySpec } from "../types";

const uk = { country: "United Kingdom" };

export const quillon: CompanySpec = {
  slug: "quillon",
  urlSegment: "quillon",
  style: { headings: "h2", boldInHeadings: false, lists: "li-p", paragraphAttr: false, spacer: false },
  about: `## About Quillon

Quillon helps nursing and midwifery students practise the parts of their training that are hardest to rehearse: the deteriorating patient at three in the morning, the drug calculation done under pressure, the conversation with a frightened relative, the practical examination where an assessor watches every step. Students work through simulated patient cases on a phone or laptop, make decisions, see the consequences, and get feedback written by experienced clinicians.

We began in 2019 as a research project between a nurse educator and a software engineer in Edinburgh, and we are now around forty people. Most of us work remotely across the UK and Europe; a small office near the Meadows is there for those who want it. Sixty-two universities in the UK, Ireland, Australia and North America use Quillon, and about 48,000 students practised on it last academic year.

We believe the quality of nursing care depends a great deal on the quality of nursing education, and that good education is built on evidence rather than enthusiasm. We try to work that way ourselves.`,
  benefits: `## Working at Quillon

- 30 days of annual leave plus public holidays, and the week between Christmas and New Year off for everyone
- An employer pension contribution of 7% for UK staff
- A personal learning budget of £1,000 a year, and a day a month set aside for study or reading
- A home-working allowance of £500 when you join and £20 a month after that
- Two gatherings a year in Edinburgh, travel and accommodation paid
- Enhanced parental leave of 26 weeks at full pay, regardless of gender or how you become a parent

Colleagues outside the UK are employed through an employer of record, with benefits matched as closely as local law allows. Quillon is an equal opportunity employer. We particularly welcome applications from people who have worked in health and social care, and we will make any reasonable adjustment you need during the application process.`,
  jobs: [
    {
      key: "clinical-content-lead",
      title: "Clinical Content Lead",
      department: "Learning",
      team: "Clinical Content",
      location: "Remote (UK or Ireland)",
      address: uk,
      secondaryLocations: [{ location: "Ireland", country: "Ireland" }],
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "UK and Ireland", currency: "GBP", min: 58000, max: 68000 }] },
      body: `## The role

Every case in Quillon is, in effect, a small piece of clinical teaching. A student meets Joseph, seventy-eight, admitted with a urinary tract infection, who by the second hour of the scenario has a falling blood pressure and a rising respiratory rate; whether the student recognises sepsis, escalates appropriately and documents what they did is the whole point of the exercise. For that to be worth anything, the clinical detail has to be right, the decisions have to be the ones a real ward would demand, and the feedback has to teach rather than merely mark. The Clinical Content Lead is responsible for making sure that it is.

We are looking for a registered nurse with substantial ward experience who wants to bring that experience into education technology. You will lead a team of four: two nurse writers, a midwife writer and a pharmacist who reviews every medicines-related case, as well as a pool of around twenty freelance clinical reviewers. You will report to our Director of Learning, Fiona, who was a senior lecturer in adult nursing for many years before she joined us.

## What the work involves

The day-to-day is a mixture of editorial leadership and clinical judgement. You will plan the case library each academic year with our university partners, deciding which conditions, settings and skills deserve new cases and which existing ones have aged badly. You will set and maintain the clinical standards that every case must meet, from how we present observations and early warning scores to how we write about consent, capacity and safeguarding. You will review cases before release, and you will be the person our writers come to when the evidence is contested or a guideline has just changed.

You will also spend real time with the people who use what we make. That means visiting nursing schools, sitting in on simulation sessions, reading student feedback (there is a great deal of it), and talking to lecturers about where their students struggle. Some of the most useful changes we have made came from a single lecturer explaining why a case did not work for her second-years.

In your first year, we would like you to lead three particular pieces of work:

- A review of our 120 adult nursing cases against the current national early warning score guidance and local escalation practice, with a clear plan for revising those that fall short
- A new series of cases on caring for people with dementia in acute settings, written with input from carers and from people living with the condition
- A lighter, quicker review process for the freelance pool, so that a case can move from first draft to release in six weeks rather than the current twelve

## Who we are looking for

You are a registered nurse with current registration with the NMC or the NMBI, and at least six years of clinical experience, most of it on hospital wards: acute medicine, surgery, older people's care, or a comparable setting where you have managed a full caseload and looked after deteriorating patients. Experience as a practice educator, a link lecturer, a clinical facilitator or a mentor to students will help a great deal, because you will need to think about how people learn clinical reasoning, not only about what the right answer is.

We do not expect you to have worked in technology before. Many of the best people in our learning team came straight from the NHS or the HSE, and we will teach you the tools and the ways of working. What you will need is an exacting eye for clinical accuracy, the ability to give clear and kind editorial feedback, and comfort with writing. Most of your influence here will be exercised through documents, comments and conversations rather than through direct care.

It would be useful, though not essential, if you hold a postgraduate qualification in education or have some experience of curriculum design or assessment. An interest in simulation, whether high-fidelity manikins or role-play with actors, would also be welcome.

## Practicalities

The role is remote, and open to anyone living in the United Kingdom or Ireland. We meet as a whole company in Edinburgh twice a year, and the learning team meets for an extra two days each term, usually at a partner university. You may keep a small amount of clinical practice alongside the role if you wish, and many of our clinicians do; we will arrange your hours around bank shifts, and we pay your registration fees.

The salary is £58,000 to £68,000 (or the euro equivalent for colleagues in Ireland), depending on experience. We expect the hiring process to take about four weeks: an initial conversation with Fiona, a short written exercise in which you review a draft case and annotate it as you would for a writer (we allow two hours and pay £150 for your time), a panel conversation with two members of the learning team and a lecturer from one of our partner universities, and a final conversation with our chief executive.`,
    },
    {
      key: "clinical-illustrator",
      title: "Illustrator, Learning Content",
      department: "Learning",
      team: "Visual Content",
      location: "Remote (Worldwide)",
      isRemote: true,
      workplaceType: "Remote",
      body: `## The role

Students learn a surprising amount from pictures. A well-drawn sequence showing how to position a patient for a lumbar puncture, a diagram of the layers of skin a subcutaneous injection should reach, an illustration of what a pressure ulcer looks like at each stage on different skin tones: these do work that paragraphs of text cannot. At present our cases rely too heavily on stock imagery that is generic, often inaccurate, and almost always shows the same narrow range of bodies. We would like to change that, and we are looking for an illustrator to help us do so.

You will join our learning team as our first in-house illustrator, working alongside clinical writers, a learning scientist and our product designer. You will be responsible for the visual language of the learning content itself, as distinct from the interface around it, and you will have a good deal of freedom to define what that language should be.

## What you will do

Most of your time will be spent producing illustrations for new and revised cases: anatomical and procedural drawings, step-by-step sequences for practical skills, and occasional scene-setting images of wards, community settings and homes. You will work from briefs prepared by our clinical writers, and every clinical image will be reviewed by a clinician before release, so you will not be expected to know the anatomy of the brachial plexus from memory. You will, however, need to be willing to learn it, ask good questions, and redraw patiently when a reviewer points out that the needle angle is wrong.

Alongside that, we would like you to build a small illustration system: a consistent style, a set of reusable figures and body templates representing a properly diverse range of ages, sizes, skin tones and disabilities, and guidance that freelancers can follow when the workload exceeds what one person can draw. Over time you may also help with short animations for the most complex procedures.

## What we hope you will bring

- A portfolio showing clear, accurate explanatory illustration; scientific, technical or educational work is ideal, but strong editorial or information illustration is also welcome
- Fluency in vector and raster tools, and a tidy approach to files that other people will need to open in two years' time
- Comfort with a review process in which accuracy matters more than taste, and an ability to absorb critique without losing your own voice
- Care about representation, particularly in how skin conditions and bodies are shown, and some idea of how to get it right
- Good written English, since most of our collaboration happens asynchronously in documents and comments

## Practicalities

The role is fully remote and open to applicants anywhere in the world, provided you can overlap for at least three hours a day with colleagues in the UK. We will ask you to share a portfolio and then to complete a small paid brief, followed by two conversations with the team.`,
    },
    {
      key: "senior-backend-engineer",
      title: "Senior Backend Engineer",
      department: "Engineering",
      team: "Platform",
      location: "Remote - EMEA",
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "EMEA", currency: "GBP", min: 75000, max: 90000 }] },
      body: `## The role

Quillon's engineering team is small: seven engineers, a designer and a product manager. The backend is a Ruby on Rails application on PostgreSQL, with a case engine that interprets branching clinical scenarios, a marking service that scores student decisions against clinician-authored rubrics, and integrations with the virtual learning environments universities use. It is a sensible, well-tested codebase that has grown faster than its architecture, and we are hiring a senior backend engineer to help it grow up gracefully.

The most demanding moments in our year are examination weeks. When a cohort of three hundred students sits a timed practice assessment at nine o'clock on a Monday, everyone starts within the same two minutes, and a slow page is not merely an irritation but a source of genuine anxiety for students who are already nervous. Much of the work we have in mind for the coming year is about making those moments uneventful.

## What you will work on

- Redesigning how the case engine stores and replays student progress, so that a lost connection never loses an attempt
- Moving the marking service onto a job queue that copes with bursts of thousands of submissions without delaying feedback
- Strengthening our LTI 1.3 integration, so that grades flow back to university systems reliably and lecturers stop emailing us spreadsheets
- Improving observability, including clearer alerting and runbooks, so that the engineer on call (there are rarely more than two pages a month) can understand a problem quickly
- Working with our data protection officer on retention and deletion, since we hold records of students, who are adults but whose learning data deserves careful handling under UK GDPR

## About you

You have spent several years building and running web applications in production, and you have been the person others rely on for the difficult parts: data modelling, performance under load, migrations on large tables that cannot afford downtime. Experience with Rails specifically is valuable but not essential if you have worked deeply with a comparable framework; we care more about judgement than about syntax. You write clearly, because a remote team depends on good written explanations, and you enjoy helping less experienced colleagues improve.

An interest in education or health is a pleasant bonus rather than a requirement.

## Practicalities

The role is remote, open to anyone in Europe, the Middle East or Africa who can work within two hours of UK time. The salary range is £75,000 to £90,000, paid in sterling or the local equivalent through our employer of record. The interview process consists of a conversation with our head of engineering, a pairing session on a small problem from our own codebase, a system design discussion, and a conversation with two colleagues from outside engineering.`,
    },
    {
      key: "learning-scientist",
      title: "Learning Scientist",
      department: "Learning",
      team: "Research",
      location: "Remote (UK)",
      address: uk,
      isRemote: true,
      workplaceType: "Remote",
      body: `## Why we are hiring a learning scientist

There is a substantial body of research on how people learn complex skills: the value of retrieval practice over rereading, of spacing practice over time, of feedback that explains rather than simply corrects, of worked examples for novices and faded guidance as they improve. Much of it is rarely applied in the design of educational software, which tends to be shaped instead by what is easy to build or pleasant to demonstrate. We started Quillon partly as a reaction to that, and we would like the evidence to shape our product more systematically than it does at present.

Our first learning scientist, who joined in 2021, has moved on to a lectureship, and we are looking for someone to take her work forward. You will be the person in the company responsible for asking whether what we build actually helps students learn, and for designing the studies that can answer that question honestly.

## What the work involves

The role sits between research and product. On the research side, you will design and run studies with our partner universities: comparisons of different feedback styles, analyses of how spacing affects performance in practical examinations, investigations of where students' clinical reasoning tends to break down. Some of these will be small internal experiments run within the product, and some will be formal studies with ethics approval and, we hope, publication. We have data on several million student decisions, collected with consent and pseudonymised, and you will work with our data engineer to make good use of it.

On the product side, you will work closely with our designers, product manager and clinical writers. You will review proposed features and case designs through the lens of the evidence, run small usability and learning studies before major changes, and help the team distinguish between what students enjoy and what helps them learn, which are related but not identical. You will also help us communicate responsibly with universities about what Quillon can and cannot be expected to achieve.

Over your first year, we would particularly like you to:

- Evaluate the adaptive review feature we launched last spring, which schedules returning cases based on past performance, and decide with the product team whether to keep, change or remove it
- Design a multi-site study, with at least three partner universities, on whether practice in Quillon improves performance in practical clinical examinations
- Write an accessible internal guide to the learning principles we design by, with examples from our own product

## Who we are looking for

You will probably hold a doctorate in educational psychology, cognitive science, health professions education or a related field, or have equivalent research experience. You will be comfortable with experimental and quasi-experimental design, with the statistics that go with them (mixed-effects models, at the least), and with qualitative methods when they are the right tool. You will be able to write code in R or Python well enough to analyse data independently.

Just as importantly, you will be able to work with people who are not researchers. Much of the value of this role lies in translation: explaining to an engineer why a particular design is likely to backfire, or to a lecturer why a study's result is less conclusive than it looks. We would value experience in health professions education highly, and some familiarity with nursing or midwifery curricula would be an advantage, but neither is essential.

## Practicalities

The role is remote and open to anyone living in the United Kingdom, with regular travel to partner universities and to our twice-yearly gatherings in Edinburgh. You will report to our Director of Learning. We offer a competitive salary, set with reference to senior academic and industry research roles, which we are happy to discuss at the first conversation. You will be supported to publish, to present at conferences (we cover the costs of two a year), and to hold an honorary appointment at a partner university if you wish.

The process involves an initial conversation, a presentation of a piece of your own research to a small group from across the company, and a discussion of a real design question we are currently wrestling with.`,
    },
    {
      key: "university-partnerships",
      title: "University Partnerships Manager, North America",
      department: "Partnerships",
      team: "North America",
      location: "Remote (US or Canada)",
      address: { country: "United States" },
      secondaryLocations: [{ location: "Canada", country: "Canada" }],
      isRemote: true,
      workplaceType: "Remote",
      body: `## The role

Quillon arrived in North America almost by accident. A nursing faculty member in Ontario found us at a conference in 2022, piloted us with one cohort, and told colleagues; today eleven schools of nursing in the United States and Canada use Quillon, all of them through word of mouth. That is gratifying, but it is not a strategy, and we are now ready to grow more deliberately. We are looking for a University Partnerships Manager to lead that work.

This is a role that combines new partnerships with care for existing ones. You will be responsible for finding and winning new schools of nursing, from large state university programmes to community colleges offering associate degrees, and for making sure the schools already with us are getting real value from Quillon and renewing.

## What you will do

You will build relationships with deans, programme directors, simulation coordinators and faculty, understanding how each school teaches clinical skills and where Quillon might help. Many North American programmes have invested heavily in simulation laboratories and are short of time in them; others are preparing students for the NCLEX and want more practice in clinical judgement. You will need to understand those differences and talk about them knowledgeably, without overselling.

You will manage the full partnership cycle, from the first conversation through pilots, procurement (which in universities can involve committees, accessibility reviews and data protection questionnaires) and contracting. Once a school is with us, you will work with our learning team to plan onboarding for faculty and students, and you will keep in touch through the academic year. You will also represent Quillon at a handful of nursing education conferences each year and occasionally present at them alongside faculty partners.

## About you

- Several years' experience in partnerships, account management or sales in higher education, ideally with health sciences or nursing programmes
- An understanding of how academic purchasing decisions are made, and patience with how long they take
- Confidence talking with faculty about teaching and curriculum, even if you are not a clinician yourself
- Clear, thoughtful writing; much of your correspondence will be with academics who notice careless prose
- Willingness to travel within North America for about a week each month

## Practicalities

You will be our first employee in North America, so you will need a good deal of independence. You will report to our Chief Commercial Officer, who is based in Edinburgh, and you will work some early mornings to overlap with colleagues there. The role is open to applicants living in the United States or Canada. The salary range is $85,000 to $100,000 USD, with a performance bonus tied to new partnerships and renewals.`,
    },
    {
      key: "student-support-agent",
      title: "Student Support Agent",
      department: "Operations",
      team: "Student Support",
      location: "Edinburgh, Scotland",
      address: { locality: "Edinburgh", region: "Scotland", country: "United Kingdom" },
      isRemote: true,
      workplaceType: null,
      body: `## The role

Nursing and midwifery students are some of the busiest people we know. They juggle placements, shifts, assignments and often paid work and families as well, and when they come to us for help it is usually late in the evening, often the night before something is due, and sometimes in a state of some distress. Our student support team of three answers their questions, and we are looking for a fourth colleague to join them.

You will be based in Edinburgh. You may work from our office near the Meadows, from home, or a mixture of the two, as suits you; most of the team come in once or twice a week, mainly for the company of colleagues.

## What the work involves

Most questions arrive by email or through the help widget in the app. Some are straightforward: a forgotten password, a missing course code, a question about how a case is marked. Others require more thought, such as a student who believes a case marked her answer wrongly, or a lecturer whose whole cohort cannot see an assignment. You will resolve what you can, escalate what you cannot to our engineers or clinical team with a clear summary of the problem, and follow up so that nobody is left waiting without an answer.

Beyond individual questions, you will help us improve. You will keep our help centre articles accurate, notice patterns in the questions we receive and raise them with the product team, and occasionally join calls with university staff to help them get started. During examination periods the volume of questions rises sharply, and the team works a rota covering evenings until ten o'clock and some weekend hours, with time off in lieu.

## What we are looking for

- Experience in a customer or student support role, in any sector, where you have dealt with people patiently and in writing
- A clear, warm and precise writing style; a well-written reply is the most important tool you will have
- Calm under pressure, and the judgement to recognise when a message reflects something more serious than a technical problem
- Comfort learning new software quickly and explaining it simply
- Any background in nursing, midwifery, healthcare support or university administration will be particularly helpful, as will a second language

## Practicalities

This is a full-time, permanent role, and you will need to live within commuting distance of Edinburgh. We offer a competitive salary, which we will share at the first conversation, along with the benefits below. The process consists of a short written exercise, in which you reply to three real (anonymised) student messages, followed by a conversation with the team lead.`,
    },
    {
      key: "midwifery-educator",
      title: "Midwifery Educator (Contract)",
      department: "Learning",
      team: "Midwifery",
      employmentType: "Contract",
      location: "Remote (UK)",
      address: uk,
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "Weekly rate", currency: "GBP", min: 1100, max: 1300, interval: "1 WEEK" }] },
      body: `## The contract

We are expanding our midwifery library and would like a midwife educator to join us for a fixed term of six months. You will write and review around twenty new cases covering intrapartum care and the early postnatal period, including obstetric emergencies such as shoulder dystocia and postpartum haemorrhage, working closely with our midwife writer and the wider learning team.

You will need current registration as a midwife and experience teaching students, whether in practice or in a university. The contract is remote, for someone living in the UK, at three to five days a week by agreement, and pays £1,100 to £1,300 per week (pro rata for fewer days).`,
    },
    {
      key: "head-of-growth",
      title: "Head of Growth",
      department: "Commercial",
      team: "Growth",
      location: "Remote (Worldwide)",
      isRemote: true,
      workplaceType: "Remote",
      body: `## The role

Almost all of Quillon's growth so far has come from universities choosing to adopt us, usually after a lecturer has tried us with a single cohort. That has served us well, but it means that the people who actually use Quillon, the students, have very little say in whether they get it. We think there is a second route worth exploring: students discovering Quillon for themselves, using it independently, and in time persuading their programmes to adopt it. We are hiring a Head of Growth to find out whether that route is real and, if it is, to build it.

## What you will be responsible for

You will own our acquisition and conversion of individual students, from first visit to paid subscription, and our work to turn individual enthusiasm into institutional interest. In practice this means building and testing channels (we suspect student societies, placement communities and exam-season content will matter more than paid advertising, but we may well be wrong), improving our trial and onboarding, setting sensible pricing for students who pay for themselves, and working with the partnerships team so that schools hear about Quillon from their own students.

You will start with a modest budget, a part-time content writer and the support of our product team, and you will be expected to build a small team as the results justify it. You will report to our chief executive.

## About you

- You have led growth or marketing for a consumer or prosumer product, ideally in education, and you can point to results you were directly responsible for
- You are rigorous about measurement and honest about uncertainty; you would rather run a smaller experiment properly than a large one carelessly
- You understand students well enough to avoid patronising them, and you are thoughtful about marketing to people who are often under financial pressure
- You write well and can shape a voice for Quillon that is warm without being cloying

## Practicalities

The role is fully remote, and we will consider applicants anywhere in the world who can work at least four hours a day within UK business hours. We will discuss compensation openly at the first conversation.`,
    },
  ],
};
