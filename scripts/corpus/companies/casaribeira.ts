// Casa Ribeira: invented. Lisbon and Porto product studio; client apps plus "Maré", its own booking
// platform for surf schools and outdoor guides. Two ads are entirely in European Portuguese.
import type { CompanySpec } from "../types";

const lisbon = { locality: "Lisbon", region: "Lisbon", country: "Portugal" };
const porto = { locality: "Porto", region: "Porto", country: "Portugal" };

export const casaribeira: CompanySpec = {
  slug: "casaribeira",
  urlSegment: "casaribeira",
  style: { headings: "bold", boldInHeadings: false, lists: "li-p", paragraphAttr: false, spacer: true },
  about: `## Who we are

Casa Ribeira is a product studio of about 45 people, split between a yellow-tiled house near the river in Lisbon's Santos and a smaller room above a bakery in Porto's Bonfim. Half of what we make is for clients: a ferry operator, a chain of physiotherapy clinics, a regional bank that wanted an app its older customers could actually use, a museum whose audio guide finally stopped crashing.

The other half is Maré, our own booking platform for surf schools and outdoor guides. These are the people who hand you a board at seven in the morning, run kayak trips on the Sado, or walk eight strangers up a trail in Gerês. Around 900 schools and guides in Portugal, Spain, France and Morocco take their bookings through Maré today.

Doing both keeps us honest. Client work shows us how other people build; Maré shows us what it feels like when the software is ours and the phone rings at 6am because a Saturday lesson went missing.`,
  benefits: `## The good stuff

- 25 working days of holidays, plus the 24th and the 31st of December
- Health insurance for you and your family from your first day
- Meal card at the maximum tax-free value
- €1,200 a year for learning, and two free days to spend it
- The laptop you prefer, and €40 a month towards working from home
- Surf lessons at Maré schools whenever the sea agrees

We want a studio where people of every background, age and story feel at home. If you need any adjustment during the interviews, tell us and we'll sort it out.`,
  jobs: [
    {
      key: "engenheiro-backend",
      title: "Engenheiro(a) de Software Backend (Elixir)",
      department: "Engenharia",
      team: "Maré",
      location: "Lisboa",
      address: { locality: "Lisboa", region: "Lisboa", country: "Portugal" },
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Portugal", currency: "EUR", min: 45000, max: 60000 }] },
      layout: ["role"],
      body: `## A Casa Ribeira

Somos um estúdio de produto com cerca de 45 pessoas, entre uma casa de azulejos amarelos em Santos, perto do rio, e uma sala por cima de uma padaria no Bonfim, no Porto. Metade do que fazemos é para clientes: um operador de ferries, uma rede de clínicas de fisioterapia, um banco regional, um museu cujo audioguia deixou finalmente de ir abaixo.

A outra metade é a Maré, a nossa plataforma de reservas para escolas de surf e guias de atividades ao ar livre. Hoje, perto de 900 escolas e guias em Portugal, Espanha, França e Marrocos recebem as suas reservas através da Maré.

## O que vais fazer

A Maré corre em Elixir e Phoenix, com PostgreSQL por baixo e LiveView no painel que as escolas usam todos os dias. É um sistema que vive ao ritmo do mar: quando a previsão da ondulação muda numa sexta-feira à noite, centenas de escolas remarcam aulas ao mesmo tempo, e os alunos querem saber no telemóvel, em segundos, se amanhã às oito ainda há aula na Costa da Caparica.

Vais entrar na equipa de backend da Maré: quatro pessoas e uma designer que se senta connosco na maior parte dos dias. No dia a dia, vais:

- Desenhar e manter a lógica de disponibilidade: instrutores, pranchas, fatos, lugares na carrinha, marés e janelas de vento
- Melhorar o motor de remarcação, que hoje usa um processo GenServer por escola e que já mostra a idade nos fins de semana de agosto
- Tratar dos pagamentos e dos reembolsos parciais, que cada escola faz à sua maneira
- Escrever testes que descrevem o comportamento real, com ExUnit e, quando faz sentido, testes de propriedades com StreamData
- Rever código com cuidado e ser revisto(a) sem drama
- Ficar de prevenção uma semana em cada cinco, com compensação; na prática, um ou dois alertas por semana

## O que procuramos

- Pelo menos três anos a construir backends em produção, um ou mais deles em Elixir; ou muita vontade de mudar para Elixir, vindo de Erlang, Ruby ou de outra linguagem funcional
- À-vontade com SQL e PostgreSQL: índices, transações, migrações que não bloqueiam tabelas às nove da manhã
- Gosto por modelar domínios confusos sem os tornar ainda mais confusos
- Português ou inglês fluente; na equipa falamos os dois, e a documentação técnica está em inglês

Valorizamos, sem ser obrigatório: experiência com sistemas de reservas ou de horários, OTP a sério (supervisores, distribuição entre nós), ou já teres dado aulas de surf. Não é piada, ajuda mesmo a perceber os clientes.

## Os primeiros meses

No primeiro mês, vais conhecer o código com alguém da equipa ao lado, corrigir dois ou três erros pequenos e passar uma manhã de sábado numa escola parceira em Carcavelos, a ver como se gere uma praia cheia com um tablet e muita paciência. Até ao terceiro mês, a ideia é que sejas tu a conduzir uma parte da reescrita do motor de remarcação, com uma proposta escrita, discutida com a equipa e dividida em passos que se possam pôr em produção um de cada vez. No verão, quando o tráfego triplica, já vais saber onde estão os pontos frágeis.

## Como trabalhamos

O modelo é híbrido: dois dias por semana no estúdio de Santos, escolhidos por ti, e o resto onde te der mais jeito. O salário bruto anual fica entre 45.000 € e 60.000 €, pago em 14 meses, conforme a experiência.

O processo tem três passos: uma conversa de 30 minutos, uma sessão de programação em par com duas pessoas da equipa (sem trabalhos de casa) e uma conversa final com a Inês, que lidera a engenharia da Maré. Tentamos responder sempre no prazo de uma semana.

## O que oferecemos

- 25 dias úteis de férias, mais o 24 e o 31 de dezembro
- Seguro de saúde para ti e para a tua família desde o primeiro dia
- Cartão refeição no valor máximo isento
- 1.200 € por ano para formação, e dois dias livres para a aproveitar
- O portátil que preferires e 40 € por mês para as despesas de trabalhar a partir de casa
- Aulas de surf nas escolas da Maré, sempre que o mar deixar

Na Casa Ribeira cabem pessoas de todas as origens, idades e percursos. Se precisares de alguma adaptação durante o processo, diz-nos.`,
    },
    {
      key: "gestor-clientes",
      title: "Gestor(a) de Clientes",
      department: "Client Services",
      team: "Estúdio Porto",
      location: "Porto",
      address: { locality: "Porto", region: "Porto", country: "Portugal" },
      isRemote: true,
      workplaceType: "Hybrid",
      layout: ["role"],
      body: `## Quem somos

A Casa Ribeira é um estúdio de produto com cerca de 45 pessoas, em Lisboa e no Porto. Desenhamos e construímos aplicações para outras empresas e temos o nosso próprio produto, a Maré, uma plataforma de reservas usada por perto de 900 escolas de surf e guias de natureza. O estúdio do Porto fica no Bonfim, num primeiro andar por cima de uma padaria, o que explica o cheiro a pão quente às sete da manhã.

## A função

Os nossos clientes do norte são cada vez mais: uma rede de clínicas de fisioterapia com sede em Braga, uma cooperativa de vinho verde que quer vender diretamente aos turistas, um operador de barcos no Douro, uma câmara municipal que precisa de uma aplicação para reservar espaços desportivos. Procuramos alguém que seja a pessoa de referência para estes clientes, do primeiro café até ao dia em que a aplicação chega às lojas e depois disso.

Não é uma função de vendas pura nem de gestão de projeto pura. Fica entre as duas: perceber o que o cliente precisa (que nem sempre é o que pede), traduzir isso para a equipa, proteger a equipa de mudanças de última hora, e dizer ao cliente, com calma e com números, quando uma ideia nova cabe no orçamento e quando não cabe.

## No dia a dia

- Acompanhar entre seis e oito contas ativas, com reuniões regulares e um relatório mensal claro, sem jargão
- Preparar propostas e orçamentos com o delivery manager e com quem vai fazer o trabalho
- Estar presente nas sessões de descoberta e nas apresentações de design, a ouvir mais do que a falar
- Detetar cedo quando uma conta está a correr mal e propor o que fazer
- Encontrar novos projetos com os clientes que já temos, sem forçar
- Ir ao cliente quando é preciso: Braga, Guimarães, Viseu, às vezes Vigo

## Procuramos alguém que

- Tenha quatro ou mais anos a gerir clientes numa agência, consultora ou estúdio digital
- Saiba ler uma estimativa de trabalho e fazer as perguntas certas a quem a escreveu
- Escreva bem em português e em inglês; vários clientes são estrangeiros e alguns falam espanhol, o que também ajuda
- Tenha carta de condução e não se importe de fazer a A3 de vez em quando
- Goste de pessoas, mesmo quando estão chateadas

Se vens de uma área próxima, como a gestão de contas numa empresa de software ou a produção numa agência de publicidade, e achas que encaixas, candidata-te na mesma. Interessa-nos mais a forma como lidas com um cliente difícil numa segunda-feira de manhã do que o nome exato dos cargos que tiveste.

## Condições

Trabalho híbrido, com três dias por semana no estúdio do Bonfim e os outros em casa. Contrato sem termo, horário flexível entre as 10h30 e as 16h00 como núcleo fixo, e carro da empresa para as visitas a clientes. O salário é falado na primeira conversa, para não perdermos tempo de ninguém.

## Benefícios

- Vinte e cinco dias de férias por ano, a que juntamos a véspera de Natal e a de Ano Novo
- Seguro de saúde extensível à família
- Cartão refeição no valor máximo isento
- Orçamento anual de 1.200 € para formação, seja um curso de negociação ou de fotografia
- Aulas de surf nas escolas da Maré, em Matosinhos ou na Póvoa

## Como é o processo

Primeiro, uma conversa de meia hora com a Marta, que gere as contas do norte e vai ser a tua colega mais próxima. Depois, pedimos-te que prepares uma pequena apresentação sobre um caso real (inventado por nós, mas baseado num cliente verdadeiro) em que o projeto derrapou e o cliente está insatisfeito: como é que conduzias a reunião seguinte? Não queremos slides bonitos, queremos perceber como pensas. Por fim, almoças connosco no Bonfim, com duas pessoas da equipa de design e engenharia. Damos sempre resposta, mesmo quando é um não.

Recebemos candidaturas de pessoas de todas as origens e percursos. Se precisares de alguma adaptação para a entrevista, basta dizer.`,
    },
    {
      key: "senior-python",
      title: "Senior Python Engineer",
      department: "Engineering",
      team: "Maré Platform",
      location: "Lisbon",
      address: lisbon,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Portugal", currency: "EUR", min: 60000, max: 75000 }] },
      body: `## The short version

Maré's booking engine is in Elixir, but everything around it that thinks about time is in Python: the scheduling service that decides which instructor takes which group, the forecast importer that reads swell and wind data every hour, and the public API that partner hostels and travel agents use to book lessons for their guests. We're looking for a senior engineer to own that Python side and make it calmer.

## What the work looks like

Our scheduling service is a FastAPI application backed by PostgreSQL, with background workers on Celery and Redis. It solves a small, stubborn problem thousands of times a day: given twelve students, three instructors who each have a different set of languages and certifications, eleven boards in three sizes and a tide that turns at 10:40, what is a fair plan for Saturday morning? Right now the answer comes from a pile of rules written over four years. Some of them contradict each other.

In your first months you'll probably:

- Untangle those rules into something a new engineer can read in an afternoon, and test properly
- Replace the hourly forecast import, which occasionally double-books a slot when two workers run at once
- Design version two of the partner API, with idempotent bookings, webhooks that retry sensibly, and documentation people don't have to email us about
- Help schools that run in more than one timezone (we have a guide outfit in the Azores and another in the Canaries, and daylight saving has bitten us twice)

Later on, there's an open question about whether parts of the scheduler should become a constraint solver. We have opinions, but we'd like yours.

## You'll feel at home here if

- You've written Python professionally for six years or more, and typed, async Python with FastAPI or a similar framework feels natural
- You understand PostgreSQL beyond the ORM: locking, isolation levels, why a unique index beats a check in code
- You've built something that books, schedules or allocates, and you remember the edge cases with a little pain
- You like pairing, and you're patient with junior colleagues (we have two on this team)
- You can explain a trade-off to our product lead in plain words, in English; Portuguese is welcome but not needed

## Nice extras

- Experience with constraint solvers or linear programming, open-source or homemade
- You've worked with iCalendar feeds or calendar sync
- You've stood on a surfboard at least once, even briefly

## Practicalities

The team is five engineers and a product lead, all in Lisbon. We come to the Santos studio on Tuesdays and Thursdays; the other days are yours. The salary range is €60,000 to €75,000 gross a year, paid in 14 instalments, as is usual in Portugal. Interviews are a chat, a pairing session on a real (simplified) scheduling bug, and a conversation with Inês, who leads Maré engineering.`,
    },
    {
      key: "flutter-developer",
      title: "Flutter Developer",
      department: "Engineering",
      team: "Client Studio",
      location: "Lisbon",
      address: lisbon,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## Hello, Flutter person

Most of the apps our studio builds for clients are written in Flutter, one codebase for both phone platforms, and we'd like another developer in the team that makes them. Right now that team is four developers, two designers and a QA engineer, sharing a long table on the top floor in Santos where the light comes in sideways in the afternoon.

## What you'd be building

Each developer usually works on one client project at a time, for three to nine months. This is what the table is working on at the moment, so you get the idea:

- A ticketing and timetable app for a river ferry operator, which has to work offline in the middle of the Tagus, where coverage disappears for four minutes
- An appointment app for a chain of physiotherapy clinics, with exercise videos, reminders and a home-exercise diary
- A loyalty app for a family of bakeries in the north, which sounds simple until you meet the 31 different kinds of discount

When there's a gap between projects, developers help on Maré's own mobile app, the one surf students use to see their lessons, sign waivers and get told that the sea is flat today.

## Day to day you'll

- Build screens from our designers' files and push back, kindly, when something won't feel right on a small phone
- Write state management that the next developer can follow (we mostly use Riverpod, with a bit of Bloc in older projects)
- Talk to REST and GraphQL backends, some of ours and some the client's, and handle their bad days gracefully
- Write widget and integration tests, and keep the release pipeline green
- Join client demos now and then, to show what you made and hear what they think

## We're hoping you have

- Two to four years of mobile development, with at least one Flutter app in the stores that you're proud of
- Solid Dart, and enough native knowledge (Kotlin or Swift) to write a small platform channel when a plugin lets you down
- An eye for detail: animation timing, text that wraps nicely, a back button that does what people expect
- Good English; most code reviews and client documents are in English, and Portuguese helps with some clients

## Small print, the nice kind

Hybrid, with two days a week at the studio. Salary between €40,000 and €52,000 gross a year, in 14 payments, depending on experience. We'll ask you to walk us through some code you've written, then do a short pairing session with one of the team. No take-home test.`,
    },
    {
      key: "ux-researcher",
      title: "UX Researcher",
      department: "Design",
      team: "Research",
      location: "Porto",
      address: porto,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## Why this role exists

For a long time, research at Casa Ribeira meant a designer phoning a couple of surf schools on a Friday afternoon. It worked better than it should have. But Maré now has around 900 schools and guides, our client projects have become bigger, and we keep being surprised by things we would have learned with a week of proper fieldwork. So we want our first dedicated researcher, based in the Porto studio.

## What you'll actually do

Your time will be split roughly evenly between Maré and client projects.

On Maré, the people we build for are small business owners who are also athletes, teachers and accountants for their own companies. A guide who runs canyoning trips in the Minho will manage bookings from a phone held in a wet hand, between groups, with a bad connection. We have plenty of usage data and very little understanding of the day that surrounds it. You'll:

- Visit schools and guides in Portugal and Spain, spend whole mornings with them, and come back with things we didn't know to ask
- Run interviews and usability sessions with the students who book through Maré, many of them tourists who don't share a language with us
- Build a small, lasting panel of schools willing to try early versions
- Turn what you learn into clear stories for the product team, not 60-slide decks

On client projects you'll plan and run discovery research: interviews, diary studies, contextual observation, and usability tests on prototypes. Recent examples include talking to patients of a physiotherapy chain about what makes them stop doing their exercises at home, and to older ferry passengers about why they still queue for paper tickets.

## You might be the one if

- You've done user research for four or more years, in-house or at an agency, and you've run studies end to end on your own
- You're comfortable with qualitative and simple quantitative methods, and you know which question each answers
- You write clearly and briefly, and you can persuade an engineer with a two-minute video clip
- You speak Portuguese and English well; Spanish or French would help a lot with Maré fieldwork
- You don't mind travelling a few days a month, occasionally with a wetsuit in the car

## How it works

You'll be part of the design team (five designers across both cities) and report to Rita, our design director, who's in Porto too. We work in the Bonfim studio three days a week. You'll have a budget for participant incentives and a say in which tools we buy. The process is a conversation, a portfolio session where you walk us through two studies, and a meeting with two of the designers.`,
    },
    {
      key: "delivery-manager",
      title: "Delivery Manager",
      department: "Studio Operations",
      team: "Delivery",
      location: "Lisbon",
      address: lisbon,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## About the role

A studio lives or dies by whether it ships what it promised, when it promised, without burning out the people who make it. We have three delivery managers and want a fourth. Each one looks after two or three client projects at a time, sometimes a piece of Maré work too, and is the person who knows, on any given Tuesday, whether a project is healthy.

We don't use the word "delivery" to mean ticket-pushing. Our delivery managers are closer to producers. They hold the plan, the budget and the relationship with the client's team together, and they protect the designers and engineers from chaos so they can do careful work.

## What a normal fortnight includes

- Planning sessions with the team, where we decide together what fits in the next two weeks and say no to the rest
- A weekly call with each client: what we did, what's next, what's at risk, in that order
- Watching the burn rate on fixed-budget projects and raising a flag at 60% spent, not at 95%
- Sorting out dependencies: the client's API that isn't ready, the app store review that's taking forever, the copy that legal still hasn't approved
- Short retrospectives that end in one or two changes we actually make
- Helping our sales lead and client managers scope new work, so estimates come from people who'll live with them

## What we'd love you to bring

- Three or more years running digital projects (apps, websites or software products) for clients, at an agency, studio or consultancy
- A practical feel for agile methods without being religious about them; some clients need Scrum, some need a Gantt chart for their board, and you can speak both
- Enough technical understanding to follow an architecture conversation and spot when an estimate sounds optimistic
- Calm under pressure, and the habit of writing things down
- Fluent English; Portuguese is a plus, since about half our clients are Portuguese

It also helps if you've dealt with a client who changed their mind three times in a week and you still like them.

## How we work

Hybrid, with Mondays and Wednesdays in the Santos studio, when planning and reviews happen, and the rest of the week wherever suits you. You'll report to Miguel, one of our two founders, who still runs studio operations himself and would very much like to stop. The interview has three parts: a conversation with Miguel, a scenario session where you plan a messy (invented) project with one of our delivery managers, and a coffee with a few people you'd be working with.`,
    },
    {
      key: "marketing-intern",
      title: "Marketing Intern",
      department: "Marketing",
      team: "Maré Growth",
      employmentType: "Intern",
      location: "Lisbon",
      address: lisbon,
      isRemote: false,
      workplaceType: "OnSite",
      body: `## The internship

Six months, starting in March, at our Lisbon studio, helping market Maré to the surf schools and outdoor guides who might use it. You'll sit with Joana, who is our whole marketing team, and get your hands on real work from the first week: the spring newsletter to 2,000 schools, short videos filmed on actual beaches, the case study about the kite school in Viana that doubled its bookings, and the stand we run at an outdoor sports fair in Porto every April.

## You'd be great if you

- Are studying, or recently finished, marketing, communication or something close to it
- Write lively, tidy English and Portuguese (Spanish or French is a lovely bonus)
- Can shoot and edit a decent 30-second video on a phone
- Like the outdoors, or at least don't mind sand in your shoes

The internship is paid €900 a month, with meal card and health insurance, and it's on-site at the Santos studio, Monday to Friday.`,
    },
    {
      key: "qa-engineer",
      title: "QA Automation Engineer",
      department: "Engineering",
      team: "Quality",
      location: "Lisbon",
      address: lisbon,
      isRemote: null,
      workplaceType: null,
      body: `## What we're after

We have one QA engineer, Tiago, and he's very good, but there are nine active projects and only one of him. So we're looking for a second, with a stronger lean towards automation, to help us move from careful manual testing before each release towards tests that run on every commit and that people actually trust.

## The landscape

You'll be working across two very different worlds:

- **Maré**, our booking platform: an Elixir backend, a Python scheduling service, a web dashboard for schools and a Flutter app for students. Bugs here mean a family turning up at a beach in Ericeira for a lesson that doesn't exist. Our end-to-end coverage is thin and flaky, and fixing that is the first big job.
- **Client apps**: mostly Flutter, some React web, each with its own client, deadlines and device list. Here QA is about release confidence: knowing on Thursday that Monday's app store submission will go through.

## Things you'll do

- Build and maintain end-to-end suites for web (we lean towards Playwright) and mobile (Flutter integration tests, plus Appium where we must)
- Make our CI pipelines run the right tests at the right time, and quarantine flaky tests with a plan to fix them, not a shrug
- Write API tests against Maré's backend, including the awkward cases: double bookings, refunds, timezone changes, a school with 400 lessons on one August Saturday
- Pair with developers on testability, so new features arrive with hooks for testing instead of needing them bolted on
- Keep a small device lab (a drawer of old phones) and decide what's in it
- Still do exploratory testing before big releases, because some bugs only show up when a person gets creative

## You'll fit in if you have

- Three or more years in QA or test automation, with real automated suites you've built and kept alive
- Good programming skills in at least one of TypeScript, Python or Dart; you'll read Elixir now and then
- Experience testing mobile apps on real devices, and opinions about emulators
- The ability to write a bug report that a tired developer can act on in five minutes
- English good enough for writing test plans; Portuguese is helpful

## The rest

You'll be part of the engineering group and work closely with Tiago, who will be very happy to see you. Most of the team comes to the Santos studio two or three days a week, and how much you join them is something we'll agree together. We'll ask you to look at a small app full of planted bugs and tell us how you'd test it; there are no trick questions.`,
    },
    {
      key: "head-of-engineering",
      title: "Head of Engineering",
      department: "Engineering",
      team: "Leadership",
      location: "Lisbon",
      address: lisbon,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Portugal", currency: "EUR", min: 85000, max: 100000 }] },
      body: `## Where we are

Casa Ribeira has 22 engineers today, spread across Lisbon and Porto, and no one whose whole job is to look after engineering. Our two founders, Miguel and Sofia, have shared that work for eight years alongside everything else, and they'd both be the first to say it shows. Inês leads engineering for Maré and does it well; the client side has three senior developers who act as leads project by project. What we lack is someone who looks across the whole studio and asks: are we building things the right way, are our people growing, and are we hiring the engineers we'll need in two years?

That's this role. You'd report to Sofia, our CEO, and join the small leadership group that decides what the studio takes on.

## What you'd be responsible for

**People.** About 22 engineers now, probably 30 by the end of next year. You'd have four or five direct reports (Inês, the client leads, our QA engineers) and be responsible for the rest through them. That means career paths that make sense in a studio, where an engineer might work on four different products in two years; fair and transparent salary bands; regular feedback that isn't left to the annual review; and a hiring process we're proud of.

**Practice.** We work in Elixir and Python on Maré, Flutter and React for most client apps, and whatever a client's existing system demands when we inherit one. Some of our choices are excellent and some are accidents. You'd set a small number of shared standards (code review, testing, security basics, how we hand a project over to a client's own team) and help each team meet them without slowing to a crawl.

**Maré's next chapter.** Maré grew from a side project into a product that hundreds of small businesses depend on every summer weekend. Its architecture still reflects the side project. Together with Inês, you'd decide what to rebuild, what to leave, and how to do it without disrupting August, when a third of the year's bookings happen.

**Commercial work.** On the client side you'd review technical proposals and estimates, join pitches for larger projects, and be the senior technical voice when a client relationship gets difficult. You won't be selling, but you'll help us not promise impossible things.

## In your first six months

- Meet everyone, one to one, in both cities, and listen more than you change
- Visit at least one Maré school on a busy Saturday and one client's office on a launch day
- Write down, in a page or two, what you think engineering at Casa Ribeira should look like in two years, and talk it through with the whole team
- Take over the engineering hiring pipeline from the founders
- Put in place a lightweight incident process for Maré, which currently relies on Inês's phone

## You're probably who we're looking for if

- You've led engineering teams of 15 or more people, including managing managers, for at least three years
- You've been hands-on recently enough to review a pull request with real comments, even if you won't write much code here
- You've worked in or with an agency or studio, and you understand the rhythm of fixed budgets, client deadlines and teams that reshuffle every few months; product experience matters as much
- You believe engineers do their best work when they understand why, and you're good at explaining why
- You can make a decision with incomplete information and change it gracefully when the information arrives
- You're comfortable working in English; Portuguese is helpful for client meetings but not required

## What it's like

You'd spend Tuesdays and Thursdays in the Lisbon studio and come up to Porto about twice a month; the rest of the week is flexible. The salary is €85,000 to €100,000 gross a year, paid in 14 instalments, and there's a profit-sharing scheme that has paid out in six of the last eight years.

We'll start with a long conversation with Sofia, followed by a session with Inês and two of our engineers about a real technical decision we made last year (and whether we got it right), then an afternoon with the leadership group. We'll also ask you to talk to us about a time something you led went badly, and what you learned from it.`,
    },
  ],
};
