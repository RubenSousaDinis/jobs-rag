// The facts chunk: one extra chunk per job that states its structured fields as plain sentences.
// PR 4a, lesson 02; spec §6.
//
// Why: title, company, location, salary and the rest live in columns, not in the description, and
// many descriptions never repeat them. Without this chunk, "remote Go job in Lisbon" can only match
// on the filters, and the answer step (PR 10) has nothing to cite for "the salary is €90k".
// Sentences, not "key: value" lines, because the embedding model was trained on prose.
//
// JobFacts is deliberately small and local: the normalised job type is being built in PR 2a, and
// PR 4b maps one onto the other.

export type Workplace = "remote" | "hybrid" | "onsite";

export type JobFacts = {
  company: string;
  title: string;
  location?: string | null;
  /**
   * Every place the ad lists, the most useful first, when `location` doesn't name them all. The match
   * sets it (PR 10q). The chunker never does: the corpus's facts passages, their hashes and their
   * embeddings stay as they are.
   */
  places?: readonly string[];
  /** How many of `places` are named; the rest are counted. */
  maxPlaces?: number;
  /** A location says "anywhere" or the like, and we can't tell whether it means it. Set as `places` is. */
  anywhereUnclear?: boolean;
  workplace?: Workplace | null;
  /** Per year, in euros, as normalised (spec §4 `salary_min_eur`, `salary_max_eur`). */
  salaryMinEur?: number | null;
  salaryMaxEur?: number | null;
  /** The compensation line as published, any currency (spec §4 `comp_summary`). */
  compSummary?: string | null;
  /** Ashby's value, e.g. "FullTime" (spec §4 `employment_type`). */
  employmentType?: string | null;
};

/** The section name of the facts chunk, after `Company — Title`. */
export const FACTS_SECTION = "Facts";

/**
 * Whether a passage is a job's facts chunk, which this site writes, and not the employer's words.
 * Its section is FACTS_SECTION and its text opens with the first sentence factsText writes for the
 * job. Both, because an ad can have its own heading called "Facts". Here, not in src/lib/ui, so the
 * CV match (src/lib/llm) can use it outside Next (PR 10a, review round 1); shapes are structural so
 * this file imports nothing.
 */
export function isFactsPassage(
  card: { title: string; company: { name: string } },
  passage: { section: string; text: string },
): boolean {
  if (passage.section !== FACTS_SECTION) return false;
  // With only title and company, factsText writes exactly its opening sentence.
  return passage.text.startsWith(factsText({ title: card.title, company: card.company.name }));
}

const EMPLOYMENT_TYPES: Record<string, string> = {
  FullTime: "full-time",
  PartTime: "part-time",
  Contract: "a contract",
  Intern: "an internship",
  Temporary: "temporary",
};

const WORKPLACES: Record<Workplace, string> = { remote: "remote", hybrid: "hybrid", onsite: "on-site" };

/**
 * The facts as sentences. A missing fact is left out, never written as "unknown": a sentence like
 * "The salary is unknown" would make every job without a salary look alike to the embedding.
 */
export function factsText(facts: JobFacts): string {
  const sentences = [`${clean(facts.title)} is a job at ${clean(facts.company)}.`];

  const location = clean(facts.location);
  const places = facts.places ?? [];
  if (places.length > 1) {
    const named = places.slice(0, facts.maxPlaces ?? places.length);
    const more = places.length - named.length;
    sentences.push(`The ad lists ${places.length} places: ${named.join(", ")}${more ? ` and ${more} more` : ""}.`);
    if (location) sentences.push(`The first location it names is ${location}.`);
  } else if (location) sentences.push(`The location is ${location}${places.length ? ` (${places[0]})` : ""}.`);

  if (facts.anywhereUnclear) sentences.push('One of its locations uses a word like "anywhere" or "global", which may be limited to a place it names.');

  if (facts.workplace) sentences.push(`The job is ${WORKPLACES[facts.workplace]}.`);

  const salary = salarySentence(facts.salaryMinEur, facts.salaryMaxEur);
  if (salary) sentences.push(salary);

  const comp = clean(facts.compSummary);
  if (comp) sentences.push(`The published compensation is ${comp.replace(/[.\s]+$/, "")}.`);

  const type = clean(facts.employmentType);
  if (type) sentences.push(`The employment type is ${EMPLOYMENT_TYPES[type] ?? type}.`);

  return sentences.join(" ");
}

function salarySentence(min?: number | null, max?: number | null): string | null {
  const ok = (n?: number | null): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
  if (ok(min) && ok(max)) {
    return min === max ? `The salary is ${eur(min)} a year.` : `The salary is ${eur(min)} to ${eur(max)} a year.`;
  }
  if (ok(min)) return `The salary is at least ${eur(min)} a year.`;
  if (ok(max)) return `The salary is up to ${eur(max)} a year.`;
  return null;
}

// Fixed format, not toLocaleString: the text is hashed, and a hash must not depend on the locale
// of the machine that computed it.
function eur(n: number): string {
  return `€${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}

function clean(s?: string | null): string {
  return (s ?? "").replace(/\s+/g, " ").trim();
}
