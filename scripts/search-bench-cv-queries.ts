// 15 CV-style search queries, for the text side's latency on CV matches (PR 5k, issue #121).
//
// Shaped like what `matchCv`'s profile step writes (src/lib/llm/match/profile.ts, PROFILE_SYSTEM_PROMPT):
// three queries per person, "a phrase of 5 to 25 words that a job ad for this person would match",
// one from the role and skills, one from the domain, one from what they could do next. The recorded
// replay answer (fixtures/llm/cv-match.json) is the model: many words, common ones ("senior",
// "engineer", "services") next to rare skill names ("invoicing", "ledger", "PostgreSQL").
//
// Written for this repo from scratch: five invented people, no real CV, no text from any ad. For
// latency and candidate overlap only, never quality: nobody judged which jobs are right for them.

export interface CvBenchQuery {
  /** Person (A–E) and angle (1 role, 2 domain, 3 next step). */
  id: string;
  query: string;
}

export const CV_BENCH_QUERIES: readonly CvBenchQuery[] = [
  // A: backend engineer in payments, ~8 years.
  { id: "A1", query: "Senior backend engineer Python Go PostgreSQL Kafka payments reconciliation microservices on AWS" },
  { id: "A2", query: "Backend engineer for fintech payments, card issuing, ledger and reconciliation products for small businesses and marketplaces" },
  { id: "A3", query: "Staff engineer or tech lead owning payments platform reliability, event-driven architecture, observability and mentoring backend engineers" },
  // B: data scientist moving into ML engineering.
  { id: "B1", query: "Data scientist machine learning Python pandas scikit-learn PyTorch SQL experimentation A/B testing forecasting" },
  { id: "B2", query: "Machine learning for retail demand forecasting, pricing optimisation and recommendation systems in e-commerce" },
  { id: "B3", query: "Machine learning engineer deploying models to production with MLOps, feature stores, Airflow, Docker and Kubernetes" },
  // C: product designer, B2B SaaS.
  { id: "C1", query: "Senior product designer Figma user research prototyping design systems interaction design for web and mobile apps" },
  { id: "C2", query: "Product design for B2B SaaS analytics dashboards, developer tools and workflow automation used by operations teams" },
  { id: "C3", query: "Lead product designer or design manager building a design team, accessibility standards and a shared component library" },
  // D: site reliability engineer.
  { id: "D1", query: "Site reliability engineer Kubernetes Terraform Prometheus Grafana Linux incident response on-call automation in Go and Bash" },
  { id: "D2", query: "Infrastructure and cloud platform engineering for high traffic consumer applications with strict uptime and latency targets" },
  { id: "D3", query: "Platform engineering lead for internal developer platform, CI/CD, cost optimisation and security compliance SOC 2" },
  // E: customer success manager, healthcare software.
  { id: "E1", query: "Customer success manager onboarding enterprise accounts, renewals, churn reduction, Salesforce and Gainsight health scores" },
  { id: "E2", query: "Customer success in healthcare technology, clinical software, hospitals and telehealth providers, HIPAA and patient data" },
  { id: "E3", query: "Head of customer success or account management leading a team, building playbooks, expansion revenue and customer advocacy" },
];
