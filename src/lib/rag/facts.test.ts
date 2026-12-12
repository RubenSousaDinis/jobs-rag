import { describe, expect, it } from "vitest";
import { factsText, type JobFacts } from "./facts";

const base: JobFacts = { company: "Acme", title: "Data Engineer" };

describe("factsText", () => {
  const cases: { name: string; facts: JobFacts; text: string }[] = [
    { name: "only the required facts", facts: base, text: "Data Engineer is a job at Acme." },
    {
      name: "every fact",
      facts: { ...base, location: "Berlin, Germany", workplace: "hybrid", salaryMinEur: 60000, salaryMaxEur: 75500, compSummary: "€60K – €75.5K", employmentType: "FullTime" },
      text:
        "Data Engineer is a job at Acme. The location is Berlin, Germany. The job is hybrid. " +
        "The salary is €60,000 to €75,500 a year. The published compensation is €60K – €75.5K. The employment type is full-time.",
    },
    { name: "on-site", facts: { ...base, workplace: "onsite" }, text: "Data Engineer is a job at Acme. The job is on-site." },
    { name: "minimum salary only", facts: { ...base, salaryMinEur: 50000 }, text: "Data Engineer is a job at Acme. The salary is at least €50,000 a year." },
    { name: "maximum salary only", facts: { ...base, salaryMaxEur: 1200000 }, text: "Data Engineer is a job at Acme. The salary is up to €1,200,000 a year." },
    { name: "equal min and max", facts: { ...base, salaryMinEur: 90000, salaryMaxEur: 90000 }, text: "Data Engineer is a job at Acme. The salary is €90,000 a year." },
    { name: "unknown employment type is kept as published", facts: { ...base, employmentType: "Freelance" }, text: "Data Engineer is a job at Acme. The employment type is Freelance." },
    { name: "a trailing full stop in the comp line is not doubled", facts: { ...base, compSummary: "Competitive. " }, text: "Data Engineer is a job at Acme. The published compensation is Competitive." },
  ];

  it.each(cases)("$name", ({ facts, text }) => {
    expect(factsText(facts)).toBe(text);
  });

  it("leaves missing facts out instead of writing 'unknown'", () => {
    const text = factsText({ ...base, location: "  ", workplace: null, salaryMinEur: null, salaryMaxEur: 0, compSummary: "", employmentType: null });
    expect(text).toBe("Data Engineer is a job at Acme.");
    expect(text).not.toMatch(/unknown|null|undefined/i);
  });
});
