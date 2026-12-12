// Saltmarsh Mutual: invented. Crop and livestock mutual insurer for Midwest farms since 1962, Des
// Moines. Modernising: parametric rainfall and heat policies, independent agents.
import type { CompanySpec } from "../types";

const desMoines = { locality: "Des Moines", region: "Iowa", country: "United States" };

export const saltmarsh: CompanySpec = {
  slug: "saltmarsh",
  urlSegment: "saltmarsh",
  style: { headings: "h3", boldInHeadings: true, lists: "li", paragraphAttr: false, spacer: false },
  about: `## About Saltmarsh Mutual

Saltmarsh Mutual was founded in 1962 by a group of corn, soybean and hog farmers in Polk County, Iowa, who pooled their premiums because no one else would insure them at a fair price. We are still a mutual company, owned by our policyholders rather than outside shareholders. Today our 200 employees and more than 600 independent agents protect some 14,000 family and mid-size farm operations across Iowa, Nebraska, Kansas, Missouri, Minnesota and the Dakotas.

Alongside traditional crop-hail and livestock coverage, we now write parametric rainfall and heat policies that pay on measured weather rather than on an adjusted loss, and we are steadily modernizing the systems that have served us for decades.`,
  benefits: `## Benefits and Total Rewards

- Medical, dental and vision coverage, with Saltmarsh paying 85% of premiums for employees and their dependents
- 401(k) plan with a dollar-for-dollar match on the first 6% of pay, vested immediately
- Annual profit-sharing contribution when the company meets its surplus goals
- 20 days of paid time off in your first year, increasing with service, plus 10 paid holidays
- Company-paid life insurance at two times annual salary, plus short- and long-term disability
- 12 weeks of paid parental leave
- Tuition reimbursement up to $5,250 per year, and full support for professional insurance designations
- Two paid volunteer days each year and a matching gift program for 4-H, FFA and local food banks
- Free parking at our downtown Des Moines office and an annual wellness reimbursement

Saltmarsh Mutual is an Equal Opportunity Employer. All qualified applicants will receive consideration without regard to race, color, religion, sex, sexual orientation, gender identity, national origin, age, disability or veteran status.`,
  jobs: [
    {
      key: "legacy-systems-engineer",
      title: "Legacy Systems Engineer (COBOL)",
      department: "Information Technology",
      team: "Core Policy Systems",
      location: "Des Moines, IA",
      address: desMoines,
      isRemote: null,
      workplaceType: null,
      ageDays: 240,
      compensation: { tiers: [{ title: "Des Moines", currency: "USD", min: 105000, max: 125000 }] },
      body: `### Position Summary

Every Saltmarsh policy written since 1984 lives in our core policy administration system, a COBOL application running on the mainframe in our Des Moines data center. It rates premiums, issues renewals, posts endorsements, and produces the overnight files our agents, reinsurers and the federal crop insurance program depend on. It is reliable, it is well understood by a shrinking number of people, and it will remain in service for several more years while we build its replacement.

We are seeking a Legacy Systems Engineer to maintain and enhance this system, and to help us move it, one piece at a time, toward the modern platform.

### Essential Responsibilities

- Maintain and modify COBOL programs for rating, policy issuance, billing and agent commissions, including annual rate and form changes that must be in production before each sales closing date
- Support the nightly batch cycle: review JCL, resolve abends, and restart jobs so that agents see accurate policy data by 7:00 a.m.
- Analyze copybooks and record layouts to document data that is not documented anywhere else
- Work with the modernization team to define interfaces, so that new services can read and eventually write policy data without double entry
- Participate in a shared on-call rotation for batch support, approximately one week in six
- Mentor two junior developers who are learning the mainframe environment

### Required Qualifications

- Five or more years of professional COBOL development in a production mainframe environment
- Working knowledge of JCL, batch scheduling, and indexed and sequential file handling
- Experience reading SQL and working with relational data on the mainframe
- Ability to explain technical constraints clearly to business analysts and underwriters
- Patience and care; changes to this system affect every policyholder we have

### Preferred Qualifications

- Insurance, banking or government experience
- Familiarity with an object-oriented language such as Java or C#, or an interest in learning one
- Experience documenting systems with limited existing documentation

### Work Location and Compensation

This position is based at our downtown Des Moines office. Arrangements for occasional remote work are discussed with the hiring manager. The salary range for this role is $105,000 to $125,000 per year, depending on experience. Candidates who are approaching retirement and would welcome a defined, multi-year engagement are warmly encouraged to apply, as are earlier-career engineers who want to learn a system that will be important for years to come.`,
    },
    {
      key: "software-engineer-i",
      title: "Software Engineer I",
      department: "Information Technology",
      team: "Digital Policyholder Services",
      location: "Des Moines, IA",
      address: desMoines,
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Des Moines", currency: "USD", min: 75000, max: 88000 }] },
      body: `### Position Summary

Saltmarsh Mutual is building its first generation of digital tools for policyholders and agents: an online portal where a farmer can view coverage, report a loss and upload photos from the field, and an agent workbench that replaces a set of paper forms and faxes that, we admit, were still in use in 2023. We are hiring a Software Engineer I to join the six-person team that builds them.

This is an entry-level position. We expect to teach you a great deal, and we have set aside time for it.

### What You Will Do

- Build features in our web applications using C# and .NET on the server and TypeScript with React in the browser
- Write automated tests and take part in code reviews, both giving and receiving feedback
- Work with PostgreSQL, including writing queries and simple schema migrations
- Fix defects reported by agents and our policyholder service center, and learn how insurance works by tracing those defects to their source
- Join ride-alongs with claims staff and agency visits during your first year, so you understand who uses what you build
- Pair regularly with senior engineers, and with our legacy systems team when your work touches the mainframe policy system

### Qualifications

- A bachelor's degree in computer science, software engineering or a related field, or equivalent practical experience such as a coding program, internships or substantial personal projects
- Zero to two years of professional software experience; recent graduates are encouraged to apply
- Familiarity with at least one object-oriented language and a basic understanding of relational databases
- Clear written communication and a willingness to ask questions early
- Authorization to work in the United States; we are unable to sponsor visas for this position

### Preferred

- An internship or project involving a web application with real users
- A background in agriculture, or family connections to farming; several of our engineers grew up on farms and it helps more than you might expect

### Development and Schedule

New engineers follow a structured twelve-month program: a dedicated mentor, a weekly learning hour, and a certification or course of your choice paid by the company. This role is on-site at our downtown Des Moines office, Monday through Friday, because we have found that new engineers learn fastest sitting next to their teammates. Core hours are 8:30 a.m. to 4:00 p.m.

The salary range is $75,000 to $88,000, with an annual merit review. Our interview process consists of a phone conversation with a recruiter, a ninety-minute technical interview in which you will write and discuss code with two engineers, and a meeting with the engineering manager.`,
    },
    {
      key: "parametric-product-analyst",
      title: "Parametric Product Analyst",
      department: "Products",
      team: "Parametric Programs",
      location: "Des Moines, IA",
      address: desMoines,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Des Moines", currency: "USD", min: 80000, max: 95000 }] },
      body: `### Position Summary

In 2024, Saltmarsh Mutual introduced its first parametric product, the Rainfall Index Policy. The idea is simple to explain to a policyholder. Before planting, the farmer selects a coverage amount and a weather station near their fields. If cumulative rainfall at that station during the growing season stays below a threshold written into the policy for a set number of consecutive weeks, the policy pays automatically. There is no claim form, no adjuster visit, and no wait for the combine to roll. When the trigger is met, payment is issued within ten business days.

That speed matters. A family operation that watched its corn burn up in a dry July should not have to wait until December, after yields are measured and paperwork is reconciled, to make its land payment or buy feed for the winter. A parametric payout puts money in the farmer's account while the decisions that matter are still being made.

The program now covers over 1,900 policies in Iowa, Nebraska and Kansas, and we added a companion Heat Stress Policy for cattle feeders last year. We are seeking a Parametric Product Analyst to help design, price, monitor and improve these products.

### Essential Responsibilities

**Product design**

- Analyze decades of station and gridded rainfall and temperature records to propose trigger levels, measurement windows and payout schedules for new counties and new crops
- Measure basis risk: how closely the index at a weather station tracks what actually happened in a policyholder's fields, and where it does not
- Compare index triggers with historical yield records from our traditional book of business, to confirm that the policy pays in the seasons when farmers truly came up short and stays quiet when they did not

**Pricing and filings**

- Work with the actuarial team to price each product, including expected payouts, loadings and reinsurance cost
- Prepare the exhibits that support rate and form filings with state insurance departments in Iowa, Nebraska and Kansas
- Document assumptions clearly enough that a regulator, a reinsurer or a colleague five years from now can follow them

**Monitoring**

- Track rainfall and heat indices for every policy throughout the season and forecast likely payouts for finance and reinsurance
- Partner with claims staff when a trigger is close, so field specialists can reach affected policyholders before payment goes out
- Investigate station outages, data corrections and edge cases, and recommend how to handle them fairly under the policy language

**Agent and policyholder education**

- Help produce plain-language materials that explain how the policy works, what it does not cover, and how it complements traditional multi-peril protection
- Present at agent meetings and the occasional county fair; you will be asked hard questions by people who have farmed for forty years

### Required Qualifications

- Bachelor's degree in statistics, agricultural economics, actuarial science, mathematics, meteorology or a related field
- Two to five years of analytical experience, preferably in insurance, agriculture, commodities or weather
- Proficiency in SQL and in Python or R for data analysis
- Comfort with time series and spatial data, and an understanding of correlation, distributions and tail risk
- The ability to write and speak plainly about complex products

### Preferred Qualifications

- Experience with gridded climate datasets or weather station networks
- Progress toward an actuarial or insurance designation
- Familiarity with agricultural production practices in the Midwest, especially corn, soybeans and cattle

### Location, Schedule and Compensation

This is a hybrid position based in Des Moines, with three days per week in the office (Tuesday through Thursday) and limited travel, about six trips a year, to agent meetings and policyholder events. The salary range is $80,000 to $95,000 per year. You will report to the Director of Parametric Programs and work daily with our actuarial, data engineering and claims teams.`,
    },
    {
      key: "claims-field-specialist",
      title: "Claims Field Specialist",
      department: "Claims",
      team: "Field Operations",
      location: "Ames, IA",
      address: { locality: "Ames", region: "Iowa", country: "United States" },
      secondaryLocations: [
        { location: "Sioux Falls, SD", locality: "Sioux Falls", region: "South Dakota", country: "United States" },
        { location: "Lincoln, NE", locality: "Lincoln", region: "Nebraska", country: "United States" },
      ],
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Field", currency: "USD", min: 58000, max: 70000 }] },
      body: `### Position Summary

When something goes wrong on a farm, a Saltmarsh Claims Field Specialist is often the first person from the company the policyholder meets. We are hiring for our Ames, Sioux Falls and Lincoln territories.

### What the Work Involves

Much of the job is traditional field adjusting. After a hailstorm you will walk fields, take stand counts and photograph damage. After a barn fire or a disease outbreak you will document livestock losses with the producer and, when needed, their veterinarian. You will write clear reports and settle claims within your authority.

The newer part of the role is different. Our Rainfall Index policies pay automatically when measured rainfall at a nearby weather station stays under the policy threshold for long enough during the growing season. No inspection is required for payment. But a summer with weeks of hot, dry weather is a hard time for farm families, and we do not want our policyholders to learn about a payout from a bank statement. When an index approaches its trigger, field specialists:

- Call or visit every affected policyholder in their territory to explain what the index shows and when payment will arrive, usually within ten business days of the trigger
- Help producers understand how the parametric payment fits alongside their traditional coverage, and whether they have other claims to file for parched or stunted fields
- Report back on conditions on the ground, which helps our product team judge how well each weather station represents the farms around it
- Connect families with county extension offices and farm stress resources when it is clear they need more than a check

### Responsibilities

- Inspect, measure and document losses on crops and livestock in accordance with policy provisions and company standards
- Settle claims within authority and recommend settlements above it
- Maintain accurate, timely claim files in our claims system, often from a tablet in a truck
- Travel extensively within your territory, typically three to four days a week during the growing and harvest seasons, with occasional overnight stays

### Qualifications

- High school diploma required; a degree in agronomy, animal science or agricultural business is preferred
- Two or more years of claims adjusting experience, or comparable experience in agronomy, farm management or ag lending
- Ability to obtain an adjuster license in Iowa, South Dakota and Nebraska within 90 days of hire (we pay for it)
- A valid driver's license and a safe driving record; a company vehicle, tablet and phone are provided
- Ability to walk uneven fields in heat and cold, climb grain bins with proper safety equipment, and lift 40 pounds
- A calm, respectful manner with people who are having one of the worst seasons of their lives

### Location and Compensation

You will live in or near Ames, Sioux Falls or Lincoln and work from your territory and our regional office. The salary range is $58,000 to $70,000, plus overtime pay during catastrophe periods and a per diem when travelling overnight.`,
    },
    {
      key: "actuarial-analyst",
      title: "Actuarial Analyst",
      department: "Finance",
      team: "Actuarial",
      location: "Des Moines, IA",
      address: desMoines,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `### Overview

Our Actuarial department is small: a Chief Actuary, two credentialed actuaries and three analysts. Each analyst works across reserving, pricing and reinsurance rather than in a single silo, which makes this a strong position for an early-career actuary who wants broad exposure. We are seeking an Actuarial Analyst to join the team.

### Key Responsibilities

- Prepare quarterly loss reserve analyses for our crop-hail, livestock mortality and parametric lines, including loss development triangles and selected factors
- Support annual rate reviews by state and product, and assemble exhibits for regulatory filings
- Model the cost and benefit of reinsurance options ahead of each treaty renewal, working with our reinsurance broker
- Analyze catastrophe exposure from severe convective storms and extreme heat events, and help maintain our probable maximum loss estimates
- Respond to questions from underwriting, finance and the parametric product team with clear analysis and a short written summary
- Help automate recurring work that today lives in large spreadsheets, moving it into Python or R with version control

### Qualifications

- Bachelor's degree in actuarial science, mathematics, statistics or a related quantitative field
- At least two preliminary actuarial exams passed, and active progress toward an associate credential
- Zero to three years of actuarial or related experience; internships count
- Strong spreadsheet skills and working knowledge of SQL; Python or R is a plus
- Attention to detail, and the confidence to say "I am not sure yet" until you are

### Exam Support

Saltmarsh Mutual offers a full exam program: paid study hours (up to 120 hours per sitting), study materials and exam fees paid by the company, and a salary increase with each exam passed. Analysts are paired with a credentialed mentor for exam planning.

### Schedule and Pay

This is a hybrid role with three days a week in our Des Moines office. The starting salary range is $70,000 to $85,000, based on exams passed and experience.`,
    },
    {
      key: "agency-sales-rep",
      title: "Agency Sales Representative",
      department: "Distribution",
      team: "Agency Development",
      location: "Remote (Iowa, Nebraska, Kansas)",
      address: { country: "United States" },
      isRemote: true,
      workplaceType: "Remote",
      compensation: {
        tiers: [{ title: "OTE", currency: "USD", min: 70000, max: 110000, ote: true }],
        commission: true,
      },
      body: `### The Opportunity

Saltmarsh Mutual sells exclusively through independent agents: small-town insurance agencies, farm co-ops and ag lenders who know their customers by name. Our Agency Sales Representatives recruit, train and support those agents. We are seeking a representative to cover a territory that runs from western Iowa through eastern Nebraska and into northeast Kansas, working from home and on the road.

### What You Will Do

- Recruit new independent agencies to represent Saltmarsh, with a goal of eight to twelve new appointments per year
- Train agents on our products, especially our newer parametric rainfall and heat policies, which require a different conversation with farmers than traditional coverage does
- Visit each agency in your territory at least quarterly, and more often ahead of sales closing dates in the spring
- Review agency production and retention, and work with struggling agencies on a plan to improve
- Represent Saltmarsh at county fairs, farm shows and co-op annual meetings
- Bring back what you hear in the field to our underwriting, marketing and product teams

### What We Are Looking For

- Three or more years of sales experience in insurance, agricultural inputs, equipment or ag lending
- An active property and casualty producer license, or the ability to obtain one within 60 days
- Comfort with spending most of your working week on rural roads, and a reliable vehicle (mileage is reimbursed)
- A genuine interest in farming and in the communities that depend on it
- You must live within the territory; candidates near Council Bluffs, Omaha, Lincoln or Manhattan, Kansas are ideal

### Compensation

On-target earnings for this role are $70,000 to $110,000 per year, combining a base salary with commission on new agency production and a retention bonus. Our representatives in established territories regularly exceed target. Full benefits apply from your first day, and we provide a laptop, phone and a monthly home office allowance.

### Hiring Process

A phone screen with our recruiter, an interview with the Director of Distribution, and a half day riding along with one of our current representatives to visit two agencies. We think the ride-along tells both of us more than any interview.`,
    },
    {
      key: "underwriter",
      title: "Senior Underwriter, Livestock",
      department: "Underwriting",
      team: "Livestock",
      location: "Des Moines, IA",
      address: desMoines,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: {
        tiers: [{ title: "Des Moines", currency: "USD", min: 95000, max: 115000 }],
        bonus: true,
      },
      body: `### Position Summary

Livestock coverage has been part of Saltmarsh Mutual since our founding, when most of our members raised hogs alongside their row crops. Today our livestock book insures cattle, hog and poultry operations against mortality from fire, windstorm, lightning, electrocution, disease and, more recently, extreme heat. We are seeking a Senior Underwriter to lead risk selection and pricing decisions on our larger and more complex livestock accounts.

### Primary Responsibilities

- Underwrite new and renewal livestock mortality accounts, including confinement hog operations, cow-calf herds and cattle feedlots with up to 25,000 head
- Evaluate biosecurity practices, ventilation and backup power systems, manure management and disaster plans, often by visiting operations in person
- Set terms, pricing and deductibles within your authority, and refer accounts above it with a clear recommendation
- Coach two underwriters and review their files
- Work with our parametric team on the Heat Stress Policy, which pays feedlots when temperature and humidity at a nearby station exceed agreed thresholds for several days
- Support agents with clear explanations of underwriting decisions, including declinations
- Contribute to guideline updates as animal health practices and regulations evolve

### Qualifications

- Seven or more years of commercial or agricultural underwriting experience, with at least three in livestock or farm lines
- A strong working knowledge of modern livestock production, ideally from personal or family experience
- CPCU, AFSB or a comparable designation preferred
- Sound judgment and the ability to explain it, in writing, to an agent and to a regulator
- Willingness to travel up to 20% of the time, mostly within Iowa, Minnesota and Nebraska

### Schedule and Compensation

This is a hybrid role with three days a week at our Des Moines office. The salary range is $95,000 to $115,000, and senior underwriters are eligible for an annual performance bonus based on the profitability of their book and on individual goals.`,
    },
    {
      key: "data-engineer-weather",
      title: "Data Engineer, Weather Data",
      department: "Information Technology",
      team: "Data & Analytics",
      location: "Des Moines, IA",
      address: desMoines,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Des Moines", currency: "USD", min: 110000, max: 130000 }] },
      body: `### About the Position

Our parametric policies pay according to what the weather actually did, so the weather data we hold has to be accurate, complete and defensible. If a station reports a rain gauge reading of zero because a bird nested in it, real money moves on that reading. We are hiring a Data Engineer to own the pipelines that collect, validate and serve the weather data behind our rainfall and heat products.

### Responsibilities

- Build and operate daily ingestion from public weather station networks, gridded precipitation and temperature products, and the commercial weather feed we license
- Design quality checks for missing readings, stuck sensors, outliers and late corrections, and decide with the product team how each case is handled
- Maintain an auditable history: for any policy, we must be able to show exactly which data we used to calculate its index on any given day, even after the source has been revised
- Model data in our PostgreSQL warehouse with dbt, and orchestrate pipelines with Apache Airflow
- Provide clean datasets to actuarial and product analysts, and APIs to the policy and claims systems
- Monitor pipeline health throughout the growing season, when daily index calculations are business-critical

### Requirements

- Four or more years of experience as a data engineer or in a similar role
- Strong Python and SQL, and experience building production pipelines with scheduling, testing and alerting
- Experience with time series or geospatial data; familiarity with formats such as NetCDF or GRIB is a significant plus
- A careful approach to data lineage and reproducibility
- Ability to explain data issues to non-technical colleagues

### Nice to Have

- A background in meteorology, hydrology or atmospheric science
- Experience in insurance or another regulated industry where data may be examined by auditors

### Working Arrangement

Hybrid, with three days a week at our Des Moines office. The salary range is $110,000 to $130,000. You will join a data team of five and report to our Manager of Data & Analytics.`,
    },
    {
      key: "compliance-analyst",
      title: "Compliance Analyst",
      department: "Legal & Compliance",
      team: "Regulatory Compliance",
      location: "Des Moines, IA",
      address: desMoines,
      isRemote: null,
      workplaceType: null,
      body: `### Position Summary

We are seeking a Compliance Analyst to help Saltmarsh Mutual meet its obligations as an insurer licensed in seven states. You will track regulatory bulletins, coordinate responses to market conduct examinations and data calls, maintain our agent licensing and appointment records, and review marketing materials before they reach policyholders. Two to four years of compliance experience in insurance or financial services, careful writing, and comfort with deadlines set by state regulators are required. Familiarity with parametric or index-based products is a plus.`,
    },
    {
      key: "hr-business-partner",
      title: "HR Business Partner",
      department: "Human Resources",
      team: "People Services",
      location: "Des Moines, IA",
      address: desMoines,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `### Position Summary

Saltmarsh Mutual is a company in transition. Many colleagues have been with us twenty or thirty years and carry knowledge that is written down nowhere. At the same time we are hiring engineers, data specialists and product people who have never worked in insurance, and some of them have never worked in Iowa. We are seeking an HR Business Partner to support both groups and help them work well together.

You will partner with the leaders of our Information Technology, Products and Claims departments, about 110 employees in total, including field staff spread across five states.

### Responsibilities

- Advise managers on performance, employee relations, organizational design and difficult conversations
- Lead our succession and knowledge transfer program for employees nearing retirement, starting with the teams that support our core policy and claims systems
- Partner with Talent Acquisition on workforce planning for technology roles, and on making our offers competitive in a market where we compete with larger insurers and national technology firms
- Coordinate the annual merit and promotion cycle for your departments
- Ensure that field employees, who rarely visit Des Moines, receive the same quality of support as office staff; expect regular visits to regional offices
- Conduct investigations when needed, fairly and with documentation
- Use employee survey and turnover data to identify issues early and recommend action

### Qualifications

- Five or more years of HR generalist or business partner experience, preferably in a multi-site organization
- Solid working knowledge of federal and Iowa employment law; familiarity with Nebraska, Kansas and Missouri is helpful
- SHRM-CP, SHRM-SCP, PHR or SPHR certification preferred
- Experience supporting technology teams, or a genuine interest in learning how they work
- Discretion, steadiness and the ability to tell a senior leader something they would rather not hear

### Work Arrangement

This hybrid position is based at our downtown Des Moines office three days a week, with travel to regional offices in Ames, Sioux Falls, Lincoln and Salina approximately once a month. You will report to our Vice President of Human Resources.`,
    },
    {
      key: "marketing-coordinator",
      title: "Marketing Coordinator",
      department: "Marketing",
      team: "Agency Marketing",
      location: "Des Moines, IA",
      address: desMoines,
      isRemote: null,
      workplaceType: null,
      body: `### Position Summary

The Marketing Coordinator supports our two-person marketing team and our 600 independent agents. You will produce co-branded brochures and postcards that agents mail to farm customers, keep our website and agent resource library up to date, coordinate our presence at about fifteen farm shows a year, and write our quarterly policyholder newsletter. A bachelor's degree in marketing, communications or agricultural communications, one to three years of experience, and solid design and writing skills are expected. The salary range is $48,000 to $55,000.`,
    },
  ],
};
