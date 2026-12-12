// Atelier Brume: invented. Paris marketplace for secondhand designer clothing and leather goods,
// with in-house authentication and a repair atelier.
import type { CompanySpec } from "../types";

const paris = { locality: "Paris", region: "Île-de-France", country: "France" };

export const atelierbrume: CompanySpec = {
  slug: "atelierbrume",
  urlSegment: "Atelier%20Brume",
  style: { headings: "h3", boldInHeadings: false, lists: "li", paragraphAttr: false, spacer: false },
  about: `## The maison

Atelier Brume is a house for clothes that have already lived once. People send us the coat they no longer wear, the handbag bought for a wedding in 2009, the loafers that never quite fitted; we examine each piece by hand, photograph it in daylight in our studio on the rue de Paradis, and find it a second owner who will love it properly.

Every item passes through our authentication room before it is listed, and nothing leaves without a signed certificate. Behind that room sits our repair atelier, where six artisans replace worn handles, re-edge leather, re-line jackets and resole shoes, so that a piece arrives in better condition than when it was sold to us.

We are around ninety people, most of us in the 10th arrondissement, and we ship to fourteen countries in Europe. We believe the most beautiful garment is often the one that already exists.`,
  benefits: `## What we offer in return

- Twenty-seven days of paid leave plus RTT days, and the week between Christmas and New Year closed for everyone
- Mutuelle covered at 80% for you and your family, with a good prévoyance
- Meal vouchers on a card, and a long table in the courtyard where we eat together on Fridays
- 50% of your Navigo pass, or a sustainable mobility allowance if you cycle
- A yearly wardrobe credit of €600 to spend on Atelier Brume, and one free repair a year from the atelier on anything you own
- Two days a year to spend in the atelier, learning to stitch, edge or polish beside our artisans

Atelier Brume welcomes every application without regard to origin, gender, age, disability or background. Tell us if you need any adjustment to the interview process and we will arrange it.`,
  jobs: [
    {
      key: "authentificateur-maroquinerie",
      title: "Authentificateur·rice Maroquinerie (CDI)",
      department: "Authentification",
      team: "Maroquinerie",
      location: "Paris",
      address: paris,
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "France", currency: "EUR", min: 32000, max: 38000 }] },
      layout: ["role"],
      body: `### Qui sommes-nous

Atelier Brume est une plateforme parisienne de mode de seconde main : vêtements de créateurs, sacs, petite maroquinerie et souliers. Chaque pièce qui nous est confiée est examinée à la main dans nos locaux de la rue de Paradis, photographiée à la lumière du jour, puis proposée à un nouveau propriétaire. Derrière la salle d'authentification se trouve notre atelier de réparation, où six artisans redonnent vie aux anses fatiguées et aux coins usés. Nous sommes environ quatre-vingt-dix, et nous expédions dans quatorze pays d'Europe.

## Le poste

Nous recherchons un·e authentificateur·rice spécialisé·e en maroquinerie pour rejoindre une équipe de sept personnes, dirigée par Hélène, qui a passé quinze ans dans le contrôle qualité d'une grande maison de la place Vendôme avant de nous rejoindre. Chaque jour, entre quarante et soixante sacs arrivent sur nos tables. Votre rôle est simple à énoncer et difficile à tenir : dire, avec certitude et preuves à l'appui, si une pièce est authentique, et dans quel état elle se trouve.

La salle d'authentification est une pièce calme, éclairée par deux grandes fenêtres sur cour et des lampes à lumière du jour. On y travaille avec des loupes, une balance de précision, un pied à coulisse, une lampe UV et, surtout, une collection de pièces de référence que nous enrichissons depuis cinq ans. Les cas difficiles ne se tranchent jamais seul : ils passent en revue collective chaque jeudi matin, autour d'un café, et la décision finale est consignée avec ses arguments. Vous y apprendrez autant que vous y apporterez.

## Vos missions au quotidien

- Examiner les sacs et la petite maroquinerie : coutures, points sellier, tranches, grain et odeur du cuir, poids et gravure des pièces métalliques, codes de fabrication, doublures
- Repérer les contrefaçons de haute qualité, de plus en plus nombreuses, et documenter précisément ce qui les trahit
- Évaluer l'état de chaque pièce selon notre grille en cinq niveaux, et décider avec l'atelier ce qui mérite une restauration avant la mise en vente
- Rédiger les certificats d'authenticité et les fiches de description qui accompagnent chaque article
- Enrichir notre base de référence interne : photos macro, mesures, évolutions des fermoirs et des étiquettes selon les années de production
- Former les nouveaux arrivants de l'équipe et répondre, de temps en temps, aux questions délicates de notre service client

## Ce que nous attendons de vous

- Au moins trois ans d'expérience en authentification, en contrôle qualité dans une maison de luxe, en salle des ventes ou chez un revendeur spécialisé
- Une connaissance fine des grandes maisons de maroquinerie françaises et italiennes, de leurs cuirs et de leurs méthodes de fabrication
- Un œil patient et une main sûre : vous savez qu'un doute se vérifie, et qu'un « je ne sais pas encore » vaut mieux qu'une erreur
- Le goût du travail bien rangé : chaque décision doit pouvoir être relue et comprise six mois plus tard
- Un français courant ; l'anglais est un plus, car certains clients écrivent depuis Bruxelles, Londres ou Milan
- Une formation en maroquinerie (CAP, BMA ou équivalent) est appréciée mais pas indispensable

## Conditions

Le poste est en CDI, à temps plein, sur place dans nos locaux du 10e arrondissement, du lundi au vendredi de 9 h à 17 h 30. La rémunération est comprise entre 32 000 et 38 000 euros bruts annuels selon l'expérience.

Vous bénéficierez de vingt-sept jours de congés payés et de RTT, d'une mutuelle prise en charge à 80 %, de titres-restaurant, du remboursement de la moitié de votre pass Navigo, d'un crédit garde-robe annuel de 600 euros et d'une réparation offerte chaque année par l'atelier.

## Comment postuler

Envoyez-nous votre CV et quelques lignes sur la contrefaçon la plus troublante que vous ayez eue entre les mains. Le processus comprend un échange téléphonique avec Hélène, puis une demi-journée à nos côtés, rémunérée, pendant laquelle vous examinerez une dizaine de pièces avec l'équipe. Nous répondons à toutes les candidatures.`,
    },
    {
      key: "senior-ios",
      title: "Senior iOS Engineer",
      department: "Product & Engineering",
      team: "Mobile",
      location: "Paris",
      address: paris,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "France", currency: "EUR", min: 75000, max: 90000 }] },
      body: `### The role

Most of our buyers find their next coat on a phone, often late in the evening, often more than once before they decide. Sixty-two percent of our orders now come through the iOS app, and it should feel like turning the pages of a beautiful catalogue rather than scrolling a warehouse inventory. We are looking for a senior engineer to take the app further, alongside one other iOS engineer, two Android engineers and the designer who shapes the whole mobile experience, Clémence.

You will be in our office three days a week, Tuesday to Thursday, in the 10th arrondissement. The salary is between €75,000 and €90,000 depending on your experience.

## What you will work on

- The product page, which carries a lot: twelve to twenty photographs per item, zoom down to the grain of the leather, the authentication certificate, the atelier's notes on any repair
- A new selling flow in which a seller photographs a bag at home and our app guides the light, the angles and the framing so the images are good enough for our authenticators to make a first opinion
- Offline-friendly favourites and price-drop alerts that arrive at the right moment, not at three in the morning
- Image performance, everywhere: our catalogue holds 180,000 items and the photographs are the product
- Moving the remaining UIKit screens to SwiftUI, gradually and without breaking what works

## What we are looking for

- Six years or more building iOS apps in Swift, with at least one app that real people used every day
- A sincere care for detail: you notice when an animation drops a frame, or when a font is half a point off
- Experience with camera capture or image processing on device, ideally with AVFoundation or Core Image
- You test the parts that matter, you review code generously, and you explain your decisions in writing
- Comfortable working in English; French is welcome but not required, and many of the team are learning

## How we will meet

A first conversation with Julien, who leads engineering. A technical discussion around a small piece of code you have written, or one we send you if you prefer. A morning in the office with the mobile team and Clémence. A final conversation with our co-founder Margaux. We aim to conclude within three weeks.`,
    },
    {
      key: "data-analyst-pricing",
      title: "Data Analyst, Pricing",
      department: "Data",
      team: "Pricing",
      location: "Paris",
      address: paris,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "France", currency: "EUR", min: 50000, max: 60000 }] },
      body: `### Why this role exists

A secondhand trench coat has no list price. Its value depends on the house that made it, the season, the size, the colour, a small mark on the cuff, and how many similar coats are waiting on our shelves this month. Today our curators set most prices by eye, helped by a spreadsheet of past sales that has grown rather wild. They are very good at it. They are also slow, and they do not always agree with each other.

We want to give them better instruments. You will join the pricing team, which is today one data scientist, Antoine, and two senior curators, and you will report to our Head of Data.

## What you will do

- Build a clear picture of how our prices move: time to sale by category and condition, the effect of a first price reduction, the items that sit for ninety days and why
- Create the dashboards our curators open every morning, and sit with them until those dashboards answer the questions they actually ask
- Design and read price experiments, honestly, including the ones that disappoint us
- Track the seasons: a shearling jacket listed in May and the same jacket listed in October are two different products, and our prices should know it
- Help Antoine evaluate the suggested-price model before it reaches the curators, and explain its errors in words a curator respects
- Study what we pay sellers: our offers must be fair and competitive, and still leave room for authentication and repair

## What you bring

- Two to four years as an analyst, ideally in retail, a marketplace or pricing
- Excellent SQL, and Python or R for the analyses SQL makes painful
- A taste for messy, categorical data, and the patience to clean it properly
- Clear writing in English or French; most of our internal documents are in English, most of our hallway conversations in French
- An eye for clothes is a pleasure but not a requirement. Curiosity about why one bag sells in three days and its twin in three months is

## Practical details

Hybrid, three days a week in the office. Salary €50,000 to €60,000 gross per year. Your first month is mostly listening: two days beside the curators as they price a delivery of eighty pieces, one morning in the authentication room, and plenty of time with the sales history before you change anything. The process: a call with our Head of Data, a short paid case study using an anonymised extract of our sales, and a conversation with Antoine and one of the curators.`,
    },
    {
      key: "crm-manager",
      title: "CRM & Lifecycle Marketing Manager",
      department: "Marketing",
      team: "Lifecycle",
      location: "Paris",
      address: paris,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `### In a few words

Our customers do not buy every week. A woman in Lyon may buy one bag from us a year, sell us two coats in the spring and open every newsletter in between without clicking. A collector in Antwerp may watch the same category every morning for a single rare piece. The way we speak to each of them should feel like a letter from a shop that knows them, not a campaign.

We are looking for someone to own every message we send after the first purchase or the first sale: emails, push notifications, the occasional SMS, and the handwritten card that goes in each parcel.

## What you will be responsible for

- Our lifecycle programme, from the welcome sequence to the reactivation of sellers who have not sent us anything for a year
- The weekly edit, our newsletter of forty pieces chosen by the curators, which reaches 410,000 subscribers in four languages
- Alerts for saved searches and price drops, built with the product team so they are precise and never noisy
- Segmentation that respects consent and GDPR to the letter, and a quiet frequency policy you will defend when other teams want one more send
- Measurement: holdout groups, honest attribution, and a monthly review of what we stopped doing and why
- The seller side of the house: reminders when a consignment is about to expire, gentle news when a piece did not pass authentication, and a thank-you when an item finds its buyer

## You may be the right person if

- You have run CRM or lifecycle marketing for four years or more, in fashion, luxury, a marketplace or an e-commerce brand with a loyal following
- You are at ease with a marketing automation platform and with SQL, enough to build your own audiences without waiting for an analyst
- You write well, and you can tell a good subject line from a clever one
- You enjoy working with the curators and the atelier, who have the best stories in the company
- French and English are both comfortable for you; Italian or German would be a lovely surprise

## Working with us

The role is hybrid, three days a week in Paris. You will report to Inès, our Marketing Director, and work with a designer and a copywriter who share their time between lifecycle and the brand. We share the salary range during the first call. In your first three months we would love you to rebuild the welcome sequence for new sellers, which still dates from our first year and still mentions a phone number we no longer use.`,
    },
    {
      key: "atelier-tailor",
      title: "Tailor, Repair Atelier",
      department: "Atelier",
      team: "Repairs",
      location: "Paris",
      address: paris,
      isRemote: false,
      workplaceType: "OnSite",
      body: `### At the workbench

Our atelier receives about two hundred garments each month: jackets to re-line, hems undone by a previous owner, moth holes in a cashmere coat, a silk blouse with a seam that gave way. We are looking for a tailor to join Rémi and the five artisans of the atelier, working at the bench from Monday to Friday, in our workshop behind the courtyard.

- Repairs and invisible mending on fine wool, cashmere, silk and technical fabrics
- Re-lining, re-buttoning and resizing, always with respect for the original construction
- Advising the authentication team on what can be saved and what cannot

You have at least five years of experience in a tailoring workshop, a couture house or a quality alterations studio, and a CAP or equivalent in garment making. French is spoken in the atelier.`,
    },
    {
      key: "country-manager-italy",
      title: "Country Manager, Italy",
      department: "Sales",
      team: "International",
      location: "Milan, Italy",
      address: { locality: "Milan", region: "Lombardy", country: "Italy" },
      isRemote: true,
      workplaceType: "Hybrid",
      body: `### Italy, next

Italy is already our third market, without anyone there. Italian buyers account for eleven percent of our orders, and Italian sellers send us some of the most beautiful leather goods we receive, often by courier to Paris, which is slow and expensive for everyone. In 2027 we open a small collection point and showroom in Milan, near Porta Venezia, and we need someone to build the business around it.

You will be our first employee in Italy. You will report to Margaux, our co-founder, and work in a coworking space in Milan with two or three days a week at the showroom once it opens. You will come to Paris about once a month.

## Your first year

- Find, sign and care for the sellers who matter most: private collectors, vintage dealers, stylists clearing their archives, families settling an estate
- Open and run the Milan collection point with one authenticator who will join you in the spring
- Build partnerships with concierges, personal shoppers and boutiques in Milan, Rome and Florence
- Shape our Italian voice with the marketing team: translations are not enough, the edit itself must feel Italian
- Report clearly on the numbers each month: supply, conversion, the average value of what we buy, returns

## Who we imagine

- Eight years or more in fashion or luxury commerce in Italy, with real experience of building something, a market, a store, a team
- A network among collectors, dealers or the fashion trade in Milan, and the sense to use it with discretion
- A good eye for leather goods and ready-to-wear, even if you are not an authenticator
- Fluent Italian and English; French is appreciated
- Comfortable being alone in a new office at first, with the whole Paris team a message away

We do not expect you to know everything about authentication on the first day. You will spend your first two weeks in Paris, in the authentication room and the atelier, so you can explain to an Italian seller exactly what happens to her bag once it leaves her hands, and why our certificate means something.

## The process

A conversation with Margaux, a meeting in Milan with our Head of Sales, and an afternoon in Paris with the authentication room and the atelier. We discuss compensation, including a variable component, from the first call.`,
    },
    {
      key: "legal-counsel",
      title: "Legal Counsel (Commercial & Consumer)",
      department: "Legal",
      team: "Legal",
      location: "Paris",
      address: paris,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `### The position

We are a company that buys, authenticates, repairs and resells luxury objects made by other people. Each of those verbs carries legal questions. When we certify that a bag is authentic, what exactly are we promising, and for how long? When a buyer in Ghent returns a coat after twelve days, which law applies? When a heritage house writes to us about the use of its name on our product pages, what is fair description and what is not?

Until now we have answered those questions with an excellent outside firm and a great deal of common sense. We are now large enough to need our first in-house lawyer. You will report to Paul, our CFO, and work closely with our co-founders, the authentication room, customer care and the product team.

You will be in the office on Mondays, Tuesdays and Thursdays. The rest of the week is yours to organise.

## The subjects on your desk

### Consumer law, in fourteen countries

- Our terms of sale and terms for sellers, and how they change for each market where we ship
- Distance-selling rules, the right of withdrawal and the legal guarantee of conformity, applied to used goods, which is less simple than it sounds
- Pricing and promotions: reference prices, the display of reductions, and how our curators may present an item as "never worn"
- The questions customer care brings you on a Tuesday afternoon, which are often the most interesting

### Authentication and intellectual property

- The wording of our certificates of authenticity, and the guarantee that stands behind them
- What to do, step by step, when a counterfeit is detected: with the seller, with the authorities, with the house concerned
- Correspondence from brands about the use of their names, logos and photographs, handled firmly and courteously
- The protection of our own name and our photographic catalogue

### Commercial contracts

- Agreements with our logistics partners, our payment providers and the platforms on which we sell
- Partnerships with boutiques, personal shoppers and the Milan showroom opening in 2027
- Supplier contracts for the atelier: leather, hardware, threads, sometimes sourced from very small workshops
- Leases, with the help of outside counsel when needed

### Data and compliance

- GDPR, together with our data protection officer, especially for marketing consent and the photographs sellers send us of their homes
- The obligations of an online marketplace under the Digital Services Act: notices, the traceability of professional sellers, transparency reports
- Anti-money-laundering vigilance on high-value purchases, which is becoming a real topic for the resale of luxury goods

## What we are looking for

- A French lawyer, admitted to the bar or holding an equivalent qualification, with five to eight years of experience in a law firm, in-house, or both
- Real depth in consumer law and commercial contracts; experience in e-commerce, retail or luxury is a strong advantage
- Some practice in intellectual property, particularly trade marks, even if you will work with specialists for the difficult cases
- The ability to write a clause a customer can understand, and a memo our co-founders will read to the end
- Fluent French and English; Italian is a plus with Milan on the way
- The temperament of a first lawyer: you prioritise, you say no when necessary, and you know when an outside firm is worth its fees

## What success looks like after a year

- Our terms of sale, certificates and seller agreements rewritten in one coherent voice, and translated with care
- A playbook for counterfeits and brand correspondence that the authentication room actually follows
- Outside legal spend lower than today, and spent on the matters that truly need it
- Product and marketing colleagues who come to you early, because you make their projects better rather than slower

## How we recruit

A conversation with Paul, a written exercise of about two hours on a real (anonymised) question we faced last year, then a meeting with our co-founders and a visit to the authentication room and the atelier, which every new colleague makes before signing. We discuss compensation openly from the first call.`,
    },
  ],
};
