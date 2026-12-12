import { describe, expect, it } from "vitest";
import { FUNCTIONS, type JobFunction } from "./enums";
import { normaliseFunction, type FunctionInput } from "./function";

// Generic title, department and team strings of the kinds seen in the real sample.
const CASES: [FunctionInput, JobFunction][] = [
  // engineering
  [{ title: "Senior Backend Engineer", department: "Engineering" }, "engineering"],
  [{ title: "Software Engineer, Full-Stack", department: "Engineering" }, "engineering"],
  [{ title: "iOS Engineer", department: "Technology and Product" }, "engineering"],
  [{ title: "Devops Engineer", department: "Engineering" }, "engineering"],
  [{ title: "Staff Product Engineer", department: "Engineering" }, "engineering"],
  [{ title: "Design Engineer", department: "Design" }, "engineering"],
  [{ title: "Forward Deployed Engineer", department: "Engineering" }, "engineering"],
  [{ title: "Senior Security Engineer", department: "Security & IT" }, "engineering"],
  [{ title: "Software Engineer – AI Agents", department: "Engineering" }, "engineering"],
  [{ title: "Technical Program Manager", department: "Product" }, "engineering"],
  [{ title: "Jr. Mechanical Engineer - Manufacturing", department: "Engineering" }, "engineering"],
  // data / ML
  [{ title: "Data Engineer", department: "Data" }, "data"],
  [{ title: "Machine Learning Engineer", department: "Engineering" }, "data"],
  [{ title: "Senior AI Engineer", department: "Engineering" }, "data"],
  [{ title: "Research Scientist", department: "Engineering" }, "data"],
  [{ title: "Analytics Engineer", department: "Operations" }, "data"],
  [{ title: "Senior Product Data Analyst", department: "Product" }, "data"],
  [{ title: "AI Strategist", department: "Sales" }, "data"],
  // product
  [{ title: "Senior Product Manager", department: "Product" }, "product"],
  [{ title: "Staff Product Manager, AI/ML", department: "Product Management" }, "product"],
  [{ title: "Product Owner", department: null }, "product"],
  [{ title: "Senior Product Operations Manager", department: "Product" }, "product"],
  // design
  [{ title: "Senior Product Designer", department: "Product" }, "design"],
  [{ title: "Brand Designer", department: "Marketing" }, "design"],
  [{ title: "UX Researcher", department: "Design" }, "design"],
  // sales
  [{ title: "Enterprise Account Executive", department: "Sales" }, "sales"],
  [{ title: "Sales Development Representative", department: "Commercial" }, "sales"],
  [{ title: "Solutions Engineer", department: "Sales" }, "sales"],
  [{ title: "Solutions Architect", department: "Sales" }, "sales"],
  [{ title: "Senior Account Executive, Marketer Direct", department: "Sales" }, "sales"],
  [{ title: "Partner Manager", department: "Commercial" }, "sales"],
  [{ title: "RevOps", department: "Sales Operations" }, "sales"],
  // marketing
  [{ title: "Product Marketing Manager", department: "GTM" }, "marketing"],
  [{ title: "Content Marketing Manager", department: "Marketing" }, "marketing"],
  [{ title: "SEO Manager", department: "Marketing" }, "marketing"],
  [{ title: "Developer Advocate", department: "Engineering" }, "marketing"],
  [{ title: "Events Coordinator", department: "GTM" }, "marketing"],
  // customer
  [{ title: "Customer Success Manager", department: "Customer Success" }, "customer"],
  [{ title: "Technical Support Engineer", department: "Customer Success" }, "customer"],
  [{ title: "Implementation Specialist", department: "GTM" }, "customer"],
  // operations
  [{ title: "Chief of Staff", department: "Operations" }, "operations"],
  [{ title: "Office Manager", department: null }, "operations"],
  [{ title: "Procurement Lead", department: "Operations" }, "operations"],
  [{ title: "Strategy and Operations, Europe", department: "Operations" }, "operations"],
  [{ title: "Program Manager (Delivery Lead)", department: "Services" }, "operations"],
  // finance
  [{ title: "Senior Accountant", department: "Finance" }, "finance"],
  [{ title: "Controller", department: "Operations" }, "finance"],
  [{ title: "Payroll Analyst", department: "Finance" }, "finance"],
  [{ title: "Quant Trader Intern", department: "Trading & Research" }, "finance"],
  // people
  [{ title: "Technical Recruiter", department: "Engineering" }, "people"],
  [{ title: "Senior HRBP", department: "People" }, "people"],
  [{ title: "Talent Acquisition Specialist", department: "People" }, "people"],
  [{ title: "People Operations Generalist", department: "Operations" }, "people"],
  // legal
  [{ title: "Commercial Counsel", department: "Operations" }, "legal"],
  [{ title: "Compliance Officer", department: "Legal & Governance" }, "legal"],
  [{ title: "Paralegal", department: null }, "legal"],
  // healthcare
  [{ title: "Nurse Practitioner - Remote", department: "Clinical" }, "healthcare"],
  [{ title: "Physical Therapist", department: null }, "healthcare"],
  // retail
  [{ title: "Store Manager", department: "Retail" }, "retail"],
  [{ title: "Barista", department: null }, "retail"],
  // the title says nothing: department, then team, decide
  [{ title: "Generalist", department: "Finance" }, "finance"],
  [{ title: "Associate", department: null, team: "Customer Support" }, "customer"],
  [{ title: "Specialist", department: "Engineering", team: "Sales" }, "engineering"],
  // nothing matches
  [{ title: "General Application", department: "General" }, "other"],
  [{ title: "Former Founder", department: "Future Opportunities" }, "other"],
];

describe("normaliseFunction", () => {
  it("has at least 40 cases", () => {
    expect(CASES.length).toBeGreaterThanOrEqual(40);
  });

  it.each(CASES)("%j → %s", (input, expected) => {
    expect(normaliseFunction(input)).toBe(expected);
  });

  it("only returns values from FUNCTIONS, and every category has a case", () => {
    const seen = new Set(CASES.map(([input]) => normaliseFunction(input)));
    for (const fn of seen) expect(FUNCTIONS).toContain(fn);
    expect([...seen].sort()).toEqual([...FUNCTIONS].sort());
  });
});
