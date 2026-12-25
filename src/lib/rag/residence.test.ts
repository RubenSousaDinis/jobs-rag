// Which sentences say where the person must live or may work from. PR 5ag (#106), lesson
// docs/lessons/5ag-the-sentence-that-says-where.md. Every ad here is invented.

import { describe, expect, it } from "vitest";
import { pickResidencePassage, residenceStrength } from "./residence";

const chunk = (id: number, text: string, heading = "Acme — Engineer › About") => ({ id, heading, text });

describe("residenceStrength", () => {
  it.each([
    "You must be based in Portugal.",
    "Candidates must currently reside in one of the following states: Ohio, Utah.",
    "Applicants need to be located within the EU.",
    "You have to live in **Lisbon** or nearby.",
    "Must be a resident of Canada",
    "You must be a US citizen.",
    "We can only hire in Spain and Portugal.",
    "At this time we are only considering applicants who live in Norway.",
    "Unfortunately we are unable to hire in Quebec.",
    "US only",
    "Remote (EU only), €70,000 to €90,000",
    "Remote - UK residents only",
    "This job is only open to people in Germany.",
    // Review round 1: common restrictions the first rules missed.
    "Must be UK-based.",
    "Applicants should be EU-based for this one.",
    "Must be in the US.",
    "You need to be in Denmark.",
    "US residency required.",
    "Residency in Portugal is required.",
    "This post requires residence in Spain.",
    "Living in Iceland is a must.",
    "Work must be performed in the United States.",
    "Employees must work from within Canada.",
    "Eligible states: CA, NY, TX, WA.",
    "Hiring countries: Spain, Italy.",
    "This role is US-only and pays a salary of $120,000.",
    "Must be based in Chile; compensation is paid monthly.",
    "Restricted to candidates in France.",
    "Must be authorized to work in the United States.",
    "Candidates must have a valid work permit for Switzerland.",
    "You must speak Dutch and be based in Belgium.",
    "You must be willing to relocate to Porto.",
    "A degree is not needed, but you must live in Austria.",
    "You don't need a degree but must be based in Malta.",
    "Malta-based specialists only",
  ])("a restriction: %s", (s) => expect(residenceStrength(s)).toBe(3));

  it.each([
    "This role is not open to candidates in Portugal.",
    "Not open to residents of Quebec.",
    "This job is not available in Colorado.",
    "Candidates in the EU will not be considered.",
    "Applicants outside of Europe will not be considered.",
    "Applications from Brazil cannot be accepted.",
    "We are not hiring in the UK.",
    "We're currently unable to employ people based in India.",
    "We don't hire outside Finland.",
    "No applicants from outside Canada.",
    "Remote in the US, excluding Ohio.",
    "Open to candidates in Europe, except Germany.",
  ])("an exclusion counts as a restriction: %s", (s) => expect(residenceStrength(s)).toBe(3));

  it.each([
    "You don't need to be based in Berlin.",
    "You do not have to live in the US.",
    "Candidates are not required to be based in the United States.",
    "You needn't live in Spain.",
    "There's no need to be located in Paris.",
    "There is no requirement to reside in Peru.",
    "This role is not limited to candidates in the US.",
    "We don't only hire in the US.",
    "It doesn't matter if you live in Portugal or Peru.",
    "Our people never have to live in Dublin.",
  ])("a restriction denied is none: %s", (s) => expect(residenceStrength(s)).toBe(0));

  it.each([
    "You should have experience managing teams located in India.",
    "You must work with customers based in Germany.",
    "You need to visit growers located in Chile.",
    "You must support tenants living in Vienna.",
    "You have to report to a director based in London.",
    "We do not accept unsolicited CVs from agencies in Europe.",
    "We do not consider AI in Hiring decisions.",
    "You will be hiring people in Brazil.",
    "You should be able to hire engineers in Poland.",
    "Source candidates based in Norway for our clients.",
    "The position leads sales in the UK.",
    "Our app is available to people in Brazil.",
    "People living in Nigeria use it daily.",
    "We only operate in Germany.",
    "We serve US citizens only.",
    "We are the only provider in France.",
    "Remote sensing in Africa.",
    "This is a Python-heavy role.",
    "You will work from our design system.",
    "Permission to work for Google.",
    "You must be available in US business hours.",
  ])("a duty, a customer, an agency: %s", (s) => expect(residenceStrength(s)).toBe(0));

  it.each([
    "This role is open to candidates in France.",
    "We welcome applications: open to applicants located anywhere in Latin America.",
    "You are eligible to work in the UK.",
    "Authorised to work in Ireland without sponsorship.",
    "Applicants with the legal right to work in Poland.",
    "Valid US work authorization.",
    "Remote within the EU",
    "Fully remote across Europe.",
    "Remote, US",
    "Remote (EMEA)",
    "US-remote",
    "Work remotely from anywhere in Italy.",
    "This is a remote role based in Porto.",
    "The position can be done remotely from Spain or Portugal.",
    "- Based in Germany",
    "Based in Brazil, you will run hiring for the region.",
    "You're located in Kenya or Uganda.",
    "Fluent in Dutch, and based in the Netherlands.",
    "We hire in Sweden, Norway and Denmark.",
    "Some roles sit in our Oslo office, and we also hire remotely across Europe.",
    "It can be done remotely anywhere within the province where you reside, in Canada.",
    "US-based; mornings preferred.",
    "Located on the Atlantic coast, or close to it.",
    "You'll work from our Porto office twice a week.",
    "This is a Braga-based role.",
    "We offer a full-time Cape Town-based position.",
  ])("says where one may work from: %s", (s) => expect(residenceStrength(s)).toBe(2));

  it.each(["Work from anywhere in the world.", "Location: Porto, Portugal", "We hire people regardless of location.", "New hires must verify their eligibility to work in the United States."])("a weaker sign: %s", (s) =>
    expect(residenceStrength(s)).toBe(1));

  it.each([
    "Our offices are in Berlin.",
    "Our offices are located in Berlin and Madrid.",
    "We are based in Lisbon.",
    "Based in Berlin, we build tools for farmers.",
    "Founded in 2015 and based in Berlin, the company is growing.",
    "We have customers in 30 countries.",
    "Our customers are located in Germany only.",
    "Customer data must be located in the EU.",
    "You will support clients based in the United States.",
    "Our team is remote across Europe.",
    "A remote-first company based in Spain.",
    "We are an equal opportunity employer and hire regardless of race, religion, national origin or citizenship in the United States.",
    "Applicants are considered without regard to protected status in the US.",
    "Reasonable accommodation is open to applicants in the United States.",
    "Portugal-based roles only: the annual salary is €50,000 to €60,000.",
    "For candidates based in Canada, the pay range is 90,000 to 110,000 CAD.",
    "If you are based in California, read our privacy notice.",
    "Come and work with us remotely in a small team.",
    "Remote only. Join us!",
    "Work from anywhere for up to 4 weeks a year.",
    "Work from anywhere in the EU for 30 days a year.",
    "We only accept applications in English.",
    "You must be fluent in German.",
    "You must be located close to excellence in everything you do.",
    "You should have worked in SaaS.",
    "We care anywhere, anytime.",
    "Experience hiring in Germany is a plus.",
    "Permanent contracts only.",
    "You will work with EU-based, US-based and local partners.",
    "Solutions should be based on Kubernetes.",
    "Location: Remote",
    "Location: Fully remote.",
    "More information for California residents is on our site.",
    "We help EU citizens open an account.",
    "You will write applications for EU and national grants.",
    "The role is fully remote, works with a US-based team.",
    "Those based in Porto may use the coworking space.",
  ])("not one: %s", (s) => expect(residenceStrength(s)).toBe(0));
});

describe("pickResidencePassage", () => {
  const job = { title: "Engineer", company: { name: "Acme" } };

  it("nothing said → null", async () => expect(await pickResidencePassage(job, [chunk(1, "We build ships.\n\nOur offices are in Berlin.")])).toBeNull());

  it("the strongest passage wins, wherever it is; the first one on a tie, whatever the ids", async () => {
    const open = chunk(9, "Remote within the EU.");
    const strict = chunk(8, "Good pay.\n\n- You must be based in Portugal.");
    const strictToo = chunk(2, "EU only.");
    expect(await pickResidencePassage(job, [open, strict, strictToo])).toBe(strict);
    expect(await pickResidencePassage(job, [open, strictToo, strict])).toBe(strictToo);
  });

  it("never the facts passage this site writes, even when the title names a place", async () => {
    const facts = chunk(1, "Engineer (US only) is a job at Acme. The location is Austin.", "Acme — Engineer (US only) › Facts");
    expect(await pickResidencePassage({ title: "Engineer (US only)", company: { name: "Acme" } }, [facts])).toBeNull();
    // An ad's own section called Facts is the ad's.
    expect(await pickResidencePassage(job, [chunk(3, "US only.", "Acme — Engineer › Facts")])).toMatchObject({ id: 3 });
  });

  it.each([
    ["a denied restriction", "You don't need to be based in Berlin.", "Candidates must reside in Germany."],
    ["a duty", "You should have experience managing teams located in India.", "You must be authorized to work in the United States."],
    ["a note to agencies", "We do not accept unsolicited CVs from agencies in Europe.", "Applicants must have the right to work in the UK."],
    ["openness", "Remote within Europe.", "This role is not open to candidates in Portugal."],
  ])("%s earlier in the ad doesn't displace the restriction", async (_label, first, second) => {
    expect((await pickResidencePassage(job, [chunk(1, first), chunk(2, second)]))?.id).toBe(2);
  });

  it("asks before each passage, and stops with nothing when told to", async () => {
    let asked = 0;
    const chunks = Array.from({ length: 5 }, (_, i) => chunk(i, "Remote within the EU."));
    expect(await pickResidencePassage(job, chunks, async () => ++asked < 3)).toBeNull();
    expect(asked).toBe(3);
  });
});
