// Five synthetic job ads for the chunking tests and lesson 02. PR 4a.
//
// Invented companies and text, written for this repo: no real job-ad text is ever committed
// (spec §20). Each ad covers one shape seen in real ads' HTML: bold-only lines used as headings,
// nested lists, no headings at all, a very long description, and a non-English ad.

import type { JobFacts } from "../facts";

export type FixtureAd = { name: string; jobId: string; facts: JobFacts; html: string };

const boldHeadings: FixtureAd = {
  name: "bold-only headings",
  jobId: "00000000-0000-4000-8000-000000000001",
  facts: {
    company: "Brambleworks",
    title: "Senior Backend Engineer",
    location: "Lisbon, Portugal",
    workplace: "hybrid",
    salaryMinEur: 70000,
    salaryMaxEur: 90000,
    employmentType: "FullTime",
  },
  html: [
    "<p>Brambleworks makes scheduling software for community gardens. Around 4,000 gardens use it to share plots, tools and water rotas.</p>",
    "<p><strong>About the role</strong></p>",
    "<p>You will join a team of five engineers who own the booking API and the notification service. The API is written in Go and runs on Postgres. We deploy many times a day and keep the on-call rota light by fixing alerts at the source.</p>",
    "<p><strong>What you'll do</strong></p>",
    "<ul><li>Design and build new endpoints for plot swaps and tool lending.</li><li>Cut the p95 latency of the availability search.</li><li>Review code and pair with the two mid-level engineers.</li><li>Write short design notes before large changes.</li></ul>",
    "<p><b>What we're looking for:</b></p>",
    "<ul><li>Five or more years building backend services.</li><li>Production experience with Go, or another typed language and a wish to learn Go.</li><li>Comfort with SQL and query plans.</li><li>Clear written English.</li></ul>",
    "<p><strong>Nice to have</strong></p>",
    "<ul><li>Event-driven systems.</li><li>Any experience with mobile push notifications.</li></ul>",
    "<p><strong>Benefits</strong><br>Thirty days of paid leave, a yearly learning budget, and two office days a week in Lisbon.</p>",
  ].join(""),
};

const nestedLists: FixtureAd = {
  name: "nested lists",
  jobId: "00000000-0000-4000-8000-000000000002",
  facts: {
    company: "Quillfeather Labs",
    title: "Machine Learning Engineer, Search",
    location: "Remote, Europe",
    workplace: "remote",
    compSummary: "€85K – €110K • Offers equity",
    employmentType: "FullTime",
  },
  html: [
    "<h2>Who we are</h2>",
    "<p>Quillfeather Labs builds a search engine for scanned archives: parish records, ship manifests and old newspapers.</p>",
    "<h2>Responsibilities</h2>",
    "<ul>",
    "<li><p>Ranking</p><ul><li>Train and evaluate learning-to-rank models.</li><li>Build offline metrics that predict online wins.<ul><li>recall at k</li><li>mean reciprocal rank</li></ul></li></ul></li>",
    "<li><p>Text extraction</p><ul><li>Improve OCR post-correction for faded print.</li><li>Detect page layout: columns, tables and captions.</li></ul></li>",
    "<li><p>Infrastructure</p><ol><li>Keep the indexing pipeline under one hour.</li><li>Own the GPU budget.</li></ol></li>",
    "</ul>",
    "<h2>Requirements</h2>",
    "<ol><li>Three years shipping ML to production.</li><li>Python, and one of PyTorch or JAX.</li><li>Experience with one of:<ul><li>Elasticsearch or OpenSearch</li><li>vector databases</li></ul></li></ol>",
    "<h3>How we work</h3>",
    "<p>Fully remote between UTC−1 and UTC+3. We meet in person twice a year.</p>",
  ].join(""),
};

const noHeadings: FixtureAd = {
  name: "no headings",
  jobId: "00000000-0000-4000-8000-000000000003",
  facts: {
    company: "Tidewater Freight",
    title: "Customer Support Specialist",
    location: "Rotterdam, Netherlands",
    workplace: null,
    employmentType: "PartTime",
  },
  html: [
    "<div>Tidewater Freight moves refrigerated cargo between North Sea ports. We are looking for a support specialist to help shippers track their containers and fix booking problems.</div>",
    "<div>Most of the work happens in our ticketing tool and on the phone. You will answer questions about arrival times, customs paperwork and temperature logs, and pass real problems to the operations team with everything they need to act.</div>",
    "<div>You speak English and Dutch well. German is a plus. You have worked in customer support before, ideally in logistics, and you stay calm when a shipper is not.</div>",
    "<div>The role is 24 hours a week, spread over four days. Shifts start at 07:00 or 11:00.</div>",
  ].join(""),
};

const portuguese: FixtureAd = {
  name: "non-English (Portuguese)",
  jobId: "00000000-0000-4000-8000-000000000004",
  facts: {
    company: "Azulejo Digital",
    title: "Engenheira/o de Frontend",
    location: "Porto, Portugal",
    workplace: "onsite",
    salaryMinEur: 38000,
    employmentType: "FullTime",
  },
  html: [
    "<p>A Azulejo Digital cria lojas online para pequenos produtores de cerâmica, vinho e azeite.</p>",
    "<p><strong>O que vais fazer</strong></p>",
    "<ul><li>Construir páginas de produto rápidas e acessíveis em React.</li><li>Melhorar o checkout em telemóveis.</li><li>Trabalhar com a equipa de design numa biblioteca de componentes.</li></ul>",
    "<p><strong>O que procuramos</strong></p>",
    "<ul><li>Dois ou mais anos de experiência com TypeScript.</li><li>Atenção à acessibilidade (WCAG).</li><li>Português fluente; inglês técnico.</li></ul>",
    "<p><strong>Benefícios</strong></p>",
    "<p>Seguro de saúde, horário flexível e almoço às sextas-feiras no escritório da Ribeira.</p>",
  ].join(""),
};

// The longest description in the 940-job sample was 59,243 characters of plain text (spec §13,
// measured). This one is generated to that length from a few invented section templates, so the
// test exercises many sections, long lists and long paragraphs without committing 59k characters
// by hand.
const LONG_TARGET_CHARS = 59_243;
const plainLength = (parts: string[]) => parts.join("").replace(/<[^>]+>/g, "").length;

function longHtml(): string {
  const topics = [
    "telemetry ingestion", "billing", "the mobile app", "fleet scheduling", "data retention",
    "access control", "the public API", "search", "reporting", "onboarding", "alerting", "exports",
  ];
  const parts = [
    "<h1>About Lanternfish Analytics</h1>",
    "<p>Lanternfish Analytics measures water quality for fish farms with floating sensors. This ad is long on purpose: it describes every area the platform team owns, one section each.</p>",
  ];
  for (let i = 0; plainLength(parts) < LONG_TARGET_CHARS; i++) {
    const topic = topics[i % topics.length]!;
    const round = Math.floor(i / topics.length) + 1;
    parts.push(`<h2>Area ${i + 1}: ${topic} (part ${round})</h2>`);
    for (let p = 1; p <= 3; p++) {
      parts.push(
        `<p>Paragraph ${p} on ${topic}. The team that owns ${topic} works in two-week cycles and writes a short plan before each one. ` +
          `In this part we expect you to review the current design of ${topic}, find the slowest step, and propose a fix with a cost estimate. ` +
          `Sensors report every thirty seconds, so a small inefficiency in ${topic} becomes a large bill at the end of the month. ` +
          `You will present the result to the farm operations group, who care most about missed alerts and late reports.</p>`,
      );
    }
    // Every third area has a long requirements list, longer than one chunk, as many real ads do.
    // Short list items are what the chunker's overlap repeats; without them it never fires.
    const items = i % 3 === 2 ? 18 : 6;
    parts.push(
      "<ul>" +
        Array.from({ length: items }, (_, k) => `<li>Task ${k + 1} for ${topic}: measure, change one thing, measure again, and write down what moved.</li>`).join("") +
        "</ul>",
    );
  }
  return parts.join("");
}

const veryLong: FixtureAd = {
  name: "very long (~59k characters)",
  jobId: "00000000-0000-4000-8000-000000000005",
  facts: {
    company: "Lanternfish Analytics",
    title: "Staff Platform Engineer",
    location: "Bergen, Norway",
    workplace: "hybrid",
    salaryMaxEur: 120000,
    employmentType: "FullTime",
  },
  html: longHtml(),
};

export const FIXTURE_ADS: FixtureAd[] = [boldHeadings, nestedLists, noHeadings, veryLong, portuguese];
