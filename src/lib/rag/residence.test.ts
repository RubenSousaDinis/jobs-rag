// Which sentences say where the person must live or may work from. PR 5ag. Every ad here is invented.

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
  ])("a restriction: %s", (s) => expect(residenceStrength(s)).toBe(3));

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

  it("stays fast on text built to make a pattern backtrack", () => {
    const t0 = performance.now();
    for (const unit of ["must be ", "remote ", "only ", "open to candidates ", "a ", "eligible to work ", "role based ", "United States ", "(".repeat(8)]) residenceStrength(unit.repeat(1500 / unit.length));
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe("pickResidencePassage", () => {
  const job = { title: "Engineer", company: { name: "Acme" } };

  it("nothing said → null", () => expect(pickResidencePassage(job, [chunk(1, "We build ships.\n\nOur offices are in Berlin.")])).toBeNull());

  it("the strongest passage wins, wherever it is; the first one on a tie, whatever the ids", () => {
    const open = chunk(9, "Remote within the EU.");
    const strict = chunk(8, "Good pay.\n\n- You must be based in Portugal.");
    const strictToo = chunk(2, "EU only.");
    expect(pickResidencePassage(job, [open, strict, strictToo])).toBe(strict);
    expect(pickResidencePassage(job, [open, strictToo, strict])).toBe(strictToo);
  });

  it("never the facts passage this site writes, even when the title names a place", () => {
    const facts = chunk(1, "Engineer (US only) is a job at Acme. The location is Austin.", "Acme — Engineer (US only) › Facts");
    expect(pickResidencePassage({ title: "Engineer (US only)", company: { name: "Acme" } }, [facts])).toBeNull();
    // An ad's own section called Facts is the ad's.
    expect(pickResidencePassage(job, [chunk(3, "US only.", "Acme — Engineer › Facts")])).toMatchObject({ id: 3 });
  });
});
