// Sundial: invented. Online grocer with dark stores in Amsterdam, Utrecht and Rotterdam.
import type { CompanySpec } from "../types";

const amsterdam = { locality: "Amsterdam", region: "North Holland", country: "Netherlands" };

export const sundialgrocers: CompanySpec = {
  slug: "sundialgrocers",
  urlSegment: "sundialgrocers",
  style: { headings: "h3", boldInHeadings: false, lists: "li", paragraphAttr: false, spacer: false },
  about: `## Sundial in short

Groceries at your door in 20 minutes. Proper groceries, though. Strawberries picked yesterday in Westland, eggs from a farm outside Amersfoort, bread baked at 4 a.m. a few streets from the store. More than half of our fresh range comes from growers within 100 km. 🥕

We run small neighbourhood stores that customers never walk into: seven in Amsterdam, three in Utrecht, two in Rotterdam. Riders on e-bikes collect bags from them and are at your door before the kettle has properly cooled.

About 300 people work here. Most of them are in the stores and on bikes. The rest sit in our office at the Houthavens in Amsterdam. We say what we think, we fix things fast, and we eat a lot of the leftover samples.`,
  benefits: `## What you get

- 25 vacation days on a full-time contract, plus 8% holiday allowance
- A pension plan where we pay two-thirds of the contribution
- A free public transport card for your commute, or an e-bike lease if you prefer to cycle
- 25% staff discount on everything in the app, and a free fruit box every week
- A €500 yearly learning budget (store staff included)
- Dutch lessons paid by us if you want them

Sundial hires people for what they can do. Background, age, gender, religion or who you love: none of it matters here. Need an adjustment to apply or to work? Tell us and we sort it out.`,
  jobs: [
    {
      key: "fresh-produce-planner",
      title: "Fresh Produce Planner",
      department: "Supply Chain",
      team: "Fresh Planning",
      location: "Amsterdam",
      address: amsterdam,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Amsterdam", currency: "EUR", min: 52000, max: 62000 }] },
      body: `### The job

Fresh food is our pride and our biggest headache. Order too little lettuce and the app shows "sold out" at 6 p.m., right when people cook. Order too much and on Thursday morning a store lead is sorting limp bunches into the bin. Both cost money. The second also hurts, because a grower worked hard for that lettuce.

You plan what our twelve stores order every day for fruit, vegetables, herbs and cut flowers. About 450 products. Most of them last two to five days. Your goal is simple to say and hard to do: every store has what customers want, and as little as possible gets thrown out.

### What you do

- Set daily order quantities per store, per product, with help from our forecasting model
- Overrule the model when you know better: a heatwave, King's Day, a school holiday in Utrecht but not in Rotterdam
- Talk with our growers every week about what is coming, what looks good and what is late
- Move stock between stores before it goes soft, and decide when something goes to our discount shelf or to the food bank
- Track spoilage per product and per store, find the patterns, fix them
- Work with the data team on better forecasts for short-life products, like berries and fresh herbs

Right now about 6% of fresh stock leaves our stores unsold. We think 3% is possible without more empty shelves. That is your number.

### Your first three months

Month one: you shadow Noor, who plans fresh today and moves to our new Antwerp project in spring. You learn the stores, the growers and the model's bad habits. Month two: you take over fruit. Month three: vegetables, herbs and flowers too, and Noor is only a phone call away.

By then we want your view on two things. Which products should we order twice a day instead of once? And which growers can deliver smaller amounts more often, so the stores carry less stock overnight?

### What you bring

- 3+ years in demand or supply planning, ideally fresh food, at a grocer, wholesaler or food producer
- Strong spreadsheet skills. SQL is a plus
- You understand shelf life, ripening and cold chain, or you want to learn it quickly
- You decide fast and explain your choices later
- English is our working language. Dutch helps a lot with growers but is not required

### Practical

Hybrid: three days a week in our Amsterdam office, the rest at home. Once a month you work a morning shift in a store, so you see what your orders look like when the crates arrive. Salary €52,000 to €62,000 a year, depending on experience. Two interviews and one case: we give you a week of real order data for strawberries and ask what you would change.`,
    },
    {
      key: "store-associate",
      title: "Store Associate (Dark Store)",
      department: "Stores",
      team: "Utrecht Stores",
      employmentType: "PartTime",
      location: "Utrecht",
      address: { locality: "Utrecht", country: "Netherlands" },
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Hourly", currency: "EUR", min: 14.5, max: 16, interval: "1 HOUR" }] },
      body: `### What you do

You pick and pack orders in our store in Utrecht Lombok. An order comes in, you walk the aisles with a scanner, you bag it, a rider takes it. Most orders are packed in under three minutes. You also unload deliveries, check dates, keep the fridges tidy.

### Hours and pay

- Part-time, 12 to 24 hours a week, you pick your shifts in our app
- Shifts between 7:00 and 23:00, seven days a week
- €14.50 to €16.00 per hour depending on age and experience, plus extra for Sundays
- No experience needed. You must be 18+ and allowed to work in the Netherlands

We like people who are quick, careful with eggs and friendly to riders.`,
    },
    {
      key: "shift-lead",
      title: "Store Shift Lead",
      department: "Stores",
      team: "Rotterdam Stores",
      location: "Rotterdam",
      address: { locality: "Rotterdam", country: "Netherlands" },
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Hourly", currency: "EUR", min: 17, max: 19, interval: "1 HOUR" }] },
      body: `### The job

You run a shift in one of our two Rotterdam stores, Kralingen or Katendrecht. That means six to ten pickers, a few hundred orders and one goal: every bag correct and out the door within four minutes.

- Plan who does what at the start of the shift
- Jump in when it gets busy, and it will on Friday evening
- Handle the morning delivery and check quality on fresh stock
- Solve problems: a missing item, a broken freezer, a rider who can't find the address
- Coach new colleagues in their first weeks

### You

- At least one year leading a team in a supermarket, warehouse or restaurant
- Calm when the order screen goes red
- Dutch or English, both is a bonus

Full-time, 38 hours, rotating day and evening shifts. €17 to €19 per hour.`,
    },
    {
      key: "data-engineer",
      title: "Data Engineer",
      department: "Tech",
      team: "Data Platform",
      location: "Amsterdam",
      address: amsterdam,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `### Why this role

Every order, every scan in a store, every rider's route and every delivery from a grower creates data. Today it lands in our warehouse in a way that works, mostly. The planners trust it. The finance team double-checks it. The store leads ignore it. We want everybody to trust it.

We are a data team of five: two analysts, a data scientist, one data engineer and a lead. You become data engineer number two.

### What you will work on

- Our pipelines: events from the app and store scanners via Kafka, batch loads from our supplier and finance systems, all into a cloud warehouse
- dbt models that the whole company uses, with tests that fail loudly before a planner sees a wrong number
- Near real-time stock levels per store, so the app stops selling things that are already gone
- Data for the forecasting model that tells our planners how much to order of products that only last a few days
- Orchestration in Airflow, which today is one big DAG that nobody likes to touch
- Costs. Our warehouse bill grew 40% last year. It should not have

### What we look for

- 3+ years as a data engineer or analytics engineer
- Strong SQL and Python. dbt experience is a must
- You have run streaming data in production, Kafka or similar
- You care about tests, documentation and naming things well
- You talk to the people who use your data, not only to other engineers

### Our stack today

- Python services and Kafka topics owned by the app teams
- A cloud data warehouse, dbt Core, Airflow, and Apache Superset for dashboards
- Terraform for infrastructure, everything in our own repository with code review on every change
- Great Expectations checks on the most important tables, though not enough of them

### Your first 90 days

First, learn the business. Spend a shift in a store and a morning with a planner. Then pick one pipeline that breaks too often and make it boring. After three months we expect you to own stock data end to end: from the scanner in the store to the number in the app.

### How we work

Hybrid, two days a week at the Houthavens office (Tuesday and Thursday). The rest of the week is yours. We ship small changes every day and keep meetings short. Once per quarter the whole tech team spends a day in a store. Yes, picking orders. It is the fastest way to learn why a stock number that is two minutes late makes a customer angry.

Pay is competitive for Amsterdam and we share the range in the first call. Process: a 30-minute intro, a technical talk about a pipeline you built, and a session with the team where we design a small piece of our stack together. No homework.`,
    },
    {
      key: "category-manager",
      title: "Category Manager, Dairy & Bakery",
      department: "Commercial",
      team: "Categories",
      location: "Amsterdam",
      address: amsterdam,
      isRemote: null,
      workplaceType: null,
      body: `### About the role

Dairy and bakery are 18% of what our customers buy. Milk, yoghurt, cheese, butter, eggs, bread, croissants on Sunday morning. They are also the products where people notice quality first. A sour bottle of milk loses a customer. A good sourdough wins one.

You own these two categories. Range, suppliers, prices, margins, promotions. You decide which Gouda we sell, which bakery we work with in Utrecht, and whether we really need six kinds of oat milk.

### Your responsibilities

- Build and manage the range for dairy, eggs, cheese and bakery, about 600 products
- Negotiate with suppliers: big Dutch dairies, small cheese farms, local bakers who deliver at dawn
- Find new local producers within our 100 km promise, and help them grow with us
- Set prices and promotions together with our pricing analyst
- Own the numbers: sales, margin, availability, how much we throw away at the end of each day
- Work closely with our planners and store teams, because a great product that arrives late is a bad product

### What you need

- 4+ years in category management or buying at a grocer, wholesaler or food brand
- You know the Dutch dairy and bakery market, or a comparable one
- Strong with numbers and negotiation. You walk away from a bad deal
- Dutch at a professional level, because most of our suppliers speak it
- You like visiting farms and bakeries. You will do it often

### The 100 km promise

More than half of our fresh range comes from close by. For dairy and bakery that number is lower than we like: about 35%. Big dairies are reliable and cheap. Small producers are better and harder. They have one van, one delivery day and no idea what an EDI order is. Part of your job is making it easy for them to work with us. Shorter payment terms, simple forecasts, a planner they can call. Your target for next year is 45% local in these categories without hurting margin.

### Your first months

You start with a full week in the stores and with our planners. Then you visit your ten biggest suppliers, in person. By month three you present your plan for the category: what stays, what goes, what is missing, and which producers you want to bring in.

### Good to know

You report to our Commercial Director, Jasper. The team is six category managers plus two analysts. You work from our Amsterdam office most days, and from a farmyard or a bakery on the others. We will discuss pay in the first conversation. Process: a call with Jasper, a case about our yoghurt range, and lunch with the team.`,
    },
  ],
};
