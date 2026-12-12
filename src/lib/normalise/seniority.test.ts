import { describe, expect, it } from "vitest";
import { SENIORITIES, type Seniority } from "./enums";
import { normaliseSeniority } from "./seniority";

// Generic titles of the kinds seen in the real sample; none identifies an employer.
const CASES: [string, Seniority | null][] = [
  // intern
  ["Software Engineering Intern", "intern"],
  ["Product Intern", "intern"],
  ["Summer Internship - Data", "intern"],
  ["Working Student Marketing (m/w/d)", "intern"],
  ["Werkstudent Vertrieb", "intern"],
  ["Programa de Estágio 2027", "intern"],
  ["Product Manager Intern", "intern"],
  ["Apprentice Electrician", "intern"],
  // junior
  ["Junior Backend Developer", "junior"],
  ["Jr. Mechanical Engineer", "junior"],
  ["Entry-Level Sales Representative", "junior"],
  ["Graduate Software Engineer", "junior"],
  ["Early Career Software Engineer", "junior"],
  ["Software Engineer I", "junior"],
  // mid
  ["Mid-Level Frontend Engineer", "mid"],
  ["Software Engineer II (Backend)", "mid"],
  ["Medior Developer", "mid"],
  // senior
  ["Senior Backend Engineer", "senior"],
  ["Sr. Software Engineer - Platform", "senior"],
  ["Sr Data Analyst", "senior"],
  ["Software Engineer - Senior Backend", "senior"],
  ["Accounting Senior", "senior"],
  ["Data Scientist III", "senior"],
  ["Senior Product Manager", "senior"],
  // staff, principal
  ["Staff Software Engineer", "staff"],
  ["Senior Staff Engineer", "staff"],
  ["Principal Machine Learning Engineer", "principal"],
  ["Principal Product Manager - Technical", "principal"],
  // lead
  ["Tech Lead, Payments", "lead"],
  ["Lead Designer", "lead"],
  ["Engineering Leader", "lead"],
  // manager: only when the title manages people
  ["Engineering Manager", "manager"],
  ["Senior Engineering Manager", "manager"],
  ["Manager, Accounting", "manager"],
  ["Senior Manager, Accounting", "manager"],
  ["BDR Team Manager", "manager"],
  ["Sales Manager, EMEA", "manager"],
  // director, executive
  ["Director of Engineering", "director"],
  ["Associate Director, Clinical Operations", "director"],
  ["Senior Director, Sales", "director"],
  ["VP of Finance", "executive"],
  ["Senior Vice President, Brand", "executive"],
  ["Head of Design", "executive"],
  ["Chief Technology Officer", "executive"],
  ["CISO", "executive"],
  // words that look like a level but aren't
  ["Product Manager", null],
  ["Account Manager", null],
  ["Customer Success Manager", null],
  ["SEO Manager", null],
  ["Chief of Staff", null],
  ["Member of Technical Staff, Infrastructure", null],
  ["Staff Accountant", null],
  ["Lead Generation Specialist", null],
  ["Executive Assistant to the CEO", null],
  ["Mid-Market Account Executive", null],
  ["Account Executive", null],
  ["Leadership Development Partner", null],
  ["Software Engineer", null],
  ["Forward Deployed Engineer", null],
];

describe("normaliseSeniority", () => {
  it("has at least 30 cases", () => {
    expect(CASES.length).toBeGreaterThanOrEqual(30);
  });

  it.each(CASES)("%s → %s", (title, expected) => {
    expect(normaliseSeniority(title)).toBe(expected);
  });

  it("only returns values from SENIORITIES", () => {
    for (const [title] of CASES) {
      const level = normaliseSeniority(title);
      if (level !== null) expect(SENIORITIES).toContain(level);
    }
  });
});
