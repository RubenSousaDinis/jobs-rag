// The passage of an ad that says where the person must live or may work from. PR 5ag (#106), lesson
// docs/lessons/5ag-the-sentence-that-says-where.md.
//
// Rules, not a model: this runs inside the search service on every request, so it has to be free,
// fast and the same every time. Each sentence of the ad (the match's own splitter, so a hit is a
// sentence the answer can cite) gets a strength:
//   3  a restriction or an exclusion: "must be based in X", "must be authorised to work in X",
//      "X only", "limited to candidates in X", "we can't hire in X", "not open to candidates in X"
//   2  where the job is open or done: "open to candidates in X", "remote within X", "based in X"
//   1  a weaker sign: "work from anywhere", "Location: X", the US eligibility-check boilerplate
//   0  neither, including the lookalikes: a restriction denied ("you don't need to live in X"),
//      duties, offices, customers, agencies, equal-opportunity text, pay notes per country
//      ("X-based roles only: the salary is …"), a perk ("work from anywhere 4 weeks a year")
// The passage holding the strongest sentence wins; on a tie, the first in the ad.
//
// A rule is a pattern that ends where a place should start, and a test of the words there. `named`
// asks the location normaliser for a country or region, for wordings that are common without one.
// `place` also takes any capitalised word, for wordings that are nearly always followed by a place
// ("must be based in Porto"): there is no city list here. Between its key words a rule allows only
// listed filler words, never "anything": "must work with customers based in X" is a duty.
//
// Known limits: English only; one passage per job, so a second one that adds to it is left out; a
// wording nobody listed scores 0; time zones and working hours are not places.
//
// Cost: ad text is not ours, so each rule looks at a bounded window around at most MAX_MATCHES
// matches, which keeps the time proportional to the text. The caller caps the text and stops between
// passages (residence-passages.ts).

import { splitSentences } from "../llm/match/sentences";
import { countriesInText, regionsInText } from "../normalise/location";
import { isFactsPassage } from "./facts";
import { sectionOf } from "./group";

export type ResidenceStrength = 0 | 1 | 2 | 3;

/** Matches of one rule looked at in one sentence. A real sentence has one or two. */
const MAX_MATCHES = 6;
/** Characters looked at on each side of a match. */
const WINDOW = 90;

/** Capitalised words that follow "in" or "Location:" in an ad and aren't places. */
const NOT_A_PLACE =
  /^(?:English|French|German|Spanish|Portuguese|Italian|Dutch|Polish|Japanese|Chinese|Mandarin|Korean|Arabic|Q[1-4]|January|February|March|April|May|June|July|August|September|October|November|December|SaaS|B2B|AI|IT|I|We|You|Remote|Fully|Virtual|Hybrid|On-?site|In-person|Flexible|Engineering|Sales|Marketing|Design|Product|Finance|Operations|Hiring|Recruit\w*|Excellence|Startups?|Python|Java\w*|TypeScript|Go|Rust|SQL|React|Kubernetes|AWS|Azure|GCP)\b/;

/** Words that may stand between the preposition and the place. */
const LEAD = /^(?:[\s(:,–-]+|(?:the|a|an|any|our|one|either|both|of|greater|continental|mainland|anywhere|in|within|following|these|same|eligible|approved|central|eastern|western|northern|southern)\b)+/;

/** A country or region the normaliser knows. "us" the pronoun and "global" the adjective are not. */
const named = (text: string): boolean => {
  const t = text.replace(/\bus\b|\bglobal(?:ly)?\b/gi, (w) => (w === "US" ? w : " "));
  return regionsInText(t).length > 0 || countriesInText(t).length > 0;
};

/** The few words right after a pattern, up to the end of the clause. */
const clauseAfter = (tail: string) => /^[\s(:,–-]*[^.;:)]{0,34}/.exec(tail)![0];
/** "in US hours" is about when, not where. */
const HOURS = /^[^.;,]{0,30}\b(?:hours|shifts?)\b/i;
const namedAfter = (tail: string) => !HOURS.test(tail) && named(clauseAfter(tail));
const placeAfter = (tail: string) => {
  const rest = tail.replace(LEAD, "");
  if (/^(?:countr(?:y|ies)|states?|provinces?|regions?|locations?)\b/.test(rest)) return true;
  return (/^\p{Lu}/u.test(rest) && !NOT_A_PLACE.test(rest) && !HOURS.test(rest)) || namedAfter(tail);
};
/** The very next words are the place: "remote, US", not "remote sensing in Africa". */
const namedNext = (tail: string) => {
  const rest = tail.replace(LEAD, "");
  return /^\p{Lu}/u.test(rest) && named(rest.split(/\s+/, 3).join(" "));
};
/** The text ends with a named place: "for US", not "US surgical". */
const endsNamed = (before: string) => {
  const words = before.split(/[\s/,(]+/).slice(-3);
  return words.some((_, i) => {
    const last = words.slice(i);
    return named(last.join(" ")) && !named(last.slice(0, -1).join(" "));
  });
};

const IN = "(?:in|within|near|of|across|inside|outside(?: of)?|anywhere|on the)";
const LIVE = `(?:based|located|living|residing|resident|domiciled|live|reside|(?:an? )?(?:permanent |legal |current )?residents?)(?: and work(?:ing)?)? ${IN}\\b`;
const APPLICANTS = "(?:candidates?|applicants?|applications?)";
const PEOPLE = "(?:candidates?|applicants?|applications?|people|persons?|talent|anyone|those|individuals|professionals|residents|engineers|contractors|employees|staff)";
const JOB = "(?:role|position|job|opportunity|vacancy|contract)";
const MUST = "(?:must|needs? to|needed to|required to|requires?(?: that)?(?: you)?(?: to)?|ha(?:ve|s) to|should|expected to)";
/** What may stand between "must" and "based": nothing about anyone else. */
const TO_BE = "(?:(?:be|have|hold|also|already|currently|physically|permanently|legally|both|either|willing|able|to|live|work|reside|you|and|or|a|an|the|valid|your|primary|home|residence) ){0,6}";
/** "must speak Dutch and be based in": another requirement first, joined to this one. */
const AND_BE = "[^.;:]{1,60}?(?:,| and| or) (?:be |currently |to be )?";
const AUTHORISED =
  "(?:(?:authori[sz](?:ed|ation)|eligible|eligibility|right|permit(?:ted)?|permission|entitled|allowed) to (?:legally |lawfully )?(?:work|be employed)|work (?:permit|visa|authori[sz]ation)|employment authori[sz]ation)(?: legally| lawfully| permanently| full-time| for any employer)?";
const HIRE = "(?:hir(?:e|ing)|employ(?:ing)?|recruit(?:ing)?|consider(?:ing)?|accept(?:ing)?)";
/** Who is hired: people, or nobody named. "Accept CVs from agencies" stops here. */
const WHOM = `(?:(?:any|new|more|only|also|currently|who|that|are|from|for|${PEOPLE}) ){0,6}(?:${LIVE}|in|from|within|outside(?: of)?|across)\\b`;
const NOT = "(?:not|no longer|unable to|cannot|can't|don't|won't|isn't|aren't)";

interface Rule {
  strength: 1 | 2 | 3;
  pattern: RegExp;
  after: (tail: string) => boolean;
  /** Skip the condition and equal-opportunity guards: the wording is a requirement by itself. */
  firm?: boolean;
  /** The company is the subject on purpose ("we hire in"), so skip the check for others before it. */
  company?: boolean;
  /** Can be a perk ("4 weeks a year"), which is not where the job is done. */
  perk?: boolean;
}

const rule = (strength: 1 | 2 | 3, pattern: string, after: Rule["after"], more: Pick<Rule, "firm" | "company" | "perk"> = {}): Rule => ({
  strength,
  pattern: new RegExp(pattern, "gi"),
  after,
  ...more,
});
const always = () => true;
const firm = { firm: true };

const RULES: readonly Rule[] = [
  // Restrictions.
  rule(3, `\\b${MUST} (?:${TO_BE}|${AND_BE})${LIVE}`, placeAfter, firm),
  rule(3, `\\b${MUST} ${TO_BE}(?:physically )?(?:be|work|working|operate)(?: remotely)?(?: from)?(?: home)? (?:in|within|inside|from)\\b`, placeAfter, firm),
  rule(3, `\\b${MUST} ${TO_BE}(?:commut(?:e|ing)|relocat(?:e|ing)) to\\b`, placeAfter, firm),
  rule(3, `\\b${MUST} (?:${TO_BE}|${AND_BE})(?:proof of |the |a |legal |legally |valid |current |unrestricted |full |existing ){0,4}${AUTHORISED} (?:in|within|from)\\b`, placeAfter, firm),
  rule(3, `\\b${MUST} (?:${TO_BE}|${AND_BE})(?:proof of |the |a |legal |legally |valid |current |unrestricted |full |existing ){0,4}${AUTHORISED} for\\b`, namedNext, firm),
  rule(3, `\\b(?:work|${JOB}|duties|services|home|residence) must be (?:physically )?(?:performed|done|carried out|completed|based|located)? ?(?:in|within|inside|from)\\b`, placeAfter, firm),
  rule(3, `\\brequires? (?:[a-z]+ )?(?:residen(?:ce|cy)|living|working) (?:in|within)\\b`, placeAfter, firm),
  rule(3, `\\b(?:residen(?:ce|cy)|living|being based|being located) (?:in|within)\\b(?=[^.;:]{2,50}\\b(?:required|requirement|mandatory|essential|necessary|a must)\\b)`, placeAfter, firm),
  rule(3, `\\b(?:limited|restricted|exclusive|exclusively|only|open only|available only|only open|only available|only possible|only offered|only considered|only remote)(?: to| for)? (?:${PEOPLE} )?(?:who are |who )?(?:${LIVE}|in|within|from|across)\\b`, namedAfter),
  rule(3, `\\b(?:limited|restricted|exclusive|exclusively|only|open only|available only|only open|only available|only offered) (?:to|for)\\b`, namedNext),
  rule(3, `\\bonly ${APPLICANTS} (?:who are |who |currently )?(?:${LIVE}|in|from|within)\\b`, placeAfter, firm),
  rule(3, `\\b(?:eligible|approved|permitted|accepted|hiring) (?:states|countries|provinces|locations|regions)(?: are| include)? ?:`, (t) => /^\s*(?:the )?\p{Lu}/u.test(t)),
  // Exclusions.
  rule(3, `\\b(?:only|unable to|not able to|cannot|can't|can not|do not|don't|not|won't|will not) (?:(?:currently|able|to|be|presently|only|yet) ){0,3}${HIRE} ${WHOM}`, placeAfter, { firm: true, company: true }),
  rule(3, `\\b${HIRE} (?:${PEOPLE} )?only (?:in|from|within)\\b`, placeAfter, { firm: true, company: true }),
  rule(3, `\\b${NOT} (?:(?:currently|be|yet|presently) )?(?:open|available|offered|eligible)(?: to| for| in)? ${WHOM}`, placeAfter, firm),
  rule(3, `\\b${NOT} (?:(?:currently|be|yet|presently) )?(?:open|available|offered) (?:in|to|for)\\b`, placeAfter, firm),
  rule(3, `\\b(?:no|not) ${APPLICANTS} (?:${LIVE}|in|from|outside(?: of)?)\\b`, placeAfter, firm),
  rule(3, `\\b${PEOPLE} (?:who are |who )?(?:${LIVE}|in|from|outside(?: of)?|within)\\b(?=[^.;:]{2,60}\\b(?:will not|won't|cannot|can't|can not|are not|aren't|not be) (?:be )?(?:considered|accepted|eligible|reviewed|hired|contacted|able)\\b)`, placeAfter, firm),

  // Where the job is open or done.
  rule(2, `\\b(?:open|limited|restricted|seeking|considering|prioriti[sz]ing|looking for)(?: to| for)? (?:(?:any|all|remote|qualified|great|only|applications|from|exceptional) ){0,3}${PEOPLE} (?:(?:who|are|currently|from|for|${PEOPLE}) ){0,3}(?:${LIVE}|in|across|within|anywhere)\\b`, placeAfter),
  rule(2, `\\b(?:open|limited|restricted|seeking|considering)(?: to| for)? ${PEOPLE} from\\b`, namedAfter),
  rule(2, `\\b${APPLICANTS} (?:who )?(?:(?:is|are|will|would|be|currently|ideally|preferably) ){0,3}${LIVE}`, placeAfter),
  rule(2, `\\b(?:for|from|to|welcome|accepting) ${APPLICANTS} (?:from |in |within |across ){1,2}`, namedAfter),
  rule(2, `\\b${AUTHORISED} (?:in|within|from)\\b`, placeAfter),
  rule(2, `\\b${AUTHORISED} for\\b`, namedNext),
  rule(2, `\\b(?:remote(?:ly)?|home[- ]based|home[- ]office|work(?:ing)? from home)\\b(?:[\\s,:()–—-]+(?:work|working|friendly|flexibility|${JOB}|but|and|is|fully|only|anywhere|based|located|open|to|within|in|from|across|throughout|the)\\b){0,5}[\\s,:()/|·•–—-]+(?=\\S)`, namedNext, { perk: true }),
  rule(2, `\\b(?:work|working|live|living|located|based|be|hire|hiring|remote|remotely)(?: (?:from|remotely|home|and|or|work|working|people|you|your)){0,4} anywhere (?:in|within|across|outside)(?: of)?\\b(?! the world)`, placeAfter, { perk: true }),
  rule(2, `\\b${JOB}(?:[ ,]+(?:is|will|would|can|may|must|could|be|fully|completely|currently|open|only|remote|remotely|hybrid|onsite|on-site|in-person|flexible|and|or|also|either|primarily|a|an|the|this|that|full-time|part-time|permanent|temporary|done|performed|worked|based|located|available|offered|filled|hired|${JOB}|work|working|from)\\b){0,8} (?:based|located|open|performed|done|available|offered|hired|filled|remote|remotely|hybrid|opportunity|onsite|on-site)(?: anywhere)? (?:in|within|from|across)\\b`, placeAfter),
  rule(2, `^(?:currently |already |ideally )?${LIVE}`, placeAfter),
  rule(2, `\\byou(?:'re| are|'ll be| will be| will| can| can be)?(?: currently| already| ideally)? ${LIVE}`, placeAfter),
  rule(2, `\\band (?:currently )?based in\\b`, namedAfter),
  rule(2, `\\b(?:hire|hiring|employ)(?: (?:remotely|globally|remote|${PEOPLE})){0,3} (?:in|from|within|across)\\b`, namedAfter, { company: true }),
  rule(2, `\\bwork (?:remotely )?from\\b(?! anywhere)`, namedAfter, { perk: true }),
  rule(2, `\\bwork (?:in person |full-time )?from our\\b(?=[^.;,]{2,30} (?:office|studio|hub|lab)\\b)`, placeAfter),
  rule(2, `\\b(?:a|an|this)(?: [a-z-]+){0,3} (?=[^\\s]+(?: [^\\s]+)?-based(?: [a-z-]+){0,2} ${JOB}\\b)`, (t) => /^\p{Lu}/u.test(t)),

  // Weaker signs.
  rule(1, `\\bhire (?:[a-z]+ )?regardless of (?:location|where)\\b`, always, { company: true }),
  rule(1, `\\b(?:work|working|live|based|remotely) (?:[a-z]+ ){0,2}?(?:from )?anywhere\\b(?! else)`, always, { perk: true }),
  rule(1, `^(?:[a-z]+ )?locations? ?[:–-]`, placeAfter),
];

/** "US only", "must be a US citizen", "US residency required": the place comes first. */
const PLACE_FIRST: readonly { strength: 2 | 3; pattern: RegExp; needs?: RegExp }[] = [
  { strength: 3, pattern: /\bonly\b/gi },
  { strength: 3, pattern: /[- ]based\b/gi, needs: /\b(?:must|needs? to|required to|ha(?:ve|s) to|should|expected to) (?:currently |also |already )?be (?:[^\s,;]+[\s/-]+){0,5}based\b/i },
  { strength: 3, pattern: /\b(?:citizens?|nationals?|(?:permanent |legal )?residents?)\b/gi, needs: /\b(?:must|needs? to|required to|ha(?:ve|s) to|only)\b(?:[^.;:]{0,20}\bbe\b)? /i },
  { strength: 3, pattern: /\b(?:citizenship|residen(?:cy|ce)|work (?:authori[sz]ation|permit|visa))\b/gi, needs: /\b(?:required|requirement|mandatory|must)\b/i },
  { strength: 2, pattern: /-based(?=$|[,;)])/gi, needs: /^(?:[^\s,;]+ ){0,2}[^\s,;]+-based\b/i },
  { strength: 2, pattern: /\b(?:work (?:authori[sz]ation|permit|visa)|remote)\b/gi },
];
const CITIZEN = /\b(?:be|only|for|to|hold)(?: an?| either| both)? [^.;]{0,24}$/i;

/** The requirement is denied: "you don't need to", "not limited to", "not only". In the match's clause. */
const DENIED =
  /\b(?:(?:not|n't|never) (?:need|have|required|necessary|limited|restricted|feel|expected|matter|only|just|worry|exclusive)|needn't|need not|no (?:need|requirement|obligation|longer (?:need|have|required))|without (?:needing|having)|(?:do|does|is|are)n't (?:need|have|required|limited|restricted|only|expected|matter|worry))\b/i;
/** Someone else is in the place, or the sentence is about what the person will do there. */
const OTHERS =
  /\b(?:data|servers?|customers?|clients?|users?|patients?|tenants|merchants|vendors?|suppliers?|partners?|agenc(?:y|ies)|equipment|warehouses?|(?:our|the) products?|apps?|platform|offices?|headquarter(?:s|ed)|hq|teams?|company|companies|startup|business|bank|colleagues|manager|portfolio|investors|founded)\b/i;
const DUTY =
  /\b(?:experience|responsib\w+|help(?:ing)?|manag(?:e|ing|ed)|lead(?:ing|s)?|support(?:ing)?|sourc(?:e|ing)|sell(?:ing)?|serv(?:e|es|ing)|operat(?:e|es|ing)|travel|interview(?:ing)?|report(?:s|ing)? to|familiar\w*|understand\w*|knowledge|you(?:'ll| will)(?: be)? (?:hire|hiring|recruit\w*|own|build|run|drive))\b/i;
/** "You will be hiring in X": the job, not where the company hires. */
const YOU_HIRE = /\b(?:you|able to)\b/i;
const WE_ARE = /\b(?:we|company|studio|agency)(?: are|'re| is)(?: a| an)?[^.;,]{0,20}$/i;
/** Matches a company can be the subject of: "we are based in", not "we are seeking candidates in". */
const ITSELF = /^(?:and )?(?:currently )?(?:based|located|remote|living|working)\b/i;
const PAY = /\b(?:salary|salaries|compensation|pay|ote|insurance|bonus|stipend|benefits)\b/i;
/** The pay for people there, after the match: "X only: the salary is", "candidates in X can expect". */
const PAY_AFTER = /^(?:[^.;:]{0,40}:|[^.;]{0,40}\b(?:can expect|earn|receive|will be paid)\b)[^.;]{0,60}\b(?:salary|compensation|pay|paid|ote)\b/i;
const CONDITION = /\b(?:if|when|whether) (?:you|candidates|applicants)\b|^for (?:all |any )?(?:candidates|applicants|jobs|roles|positions|those|residents|employees)\b/i;
const LEGAL = /\b(?:regardless of (?!location|where)|without regard|national origin\b|equal[ -](?:opportunity|employment)|protected|discriminat\w*|accommodations?|criminal|arrest|fair chance|privacy)\b/i;
const FOR_A_WHILE = /\b(?:weeks?|days?|months?)\b/i;
const VERIFY = /\bverif(?:y|ication)\b/i;
/** "Based in Berlin, we build …": the company again, this time after the place. */
const COMPANY_AFTER = /^[^.;]{0,60}?, (?:we|our|the (?:company|team)|\p{Lu}[\p{L}\d]* (?:is|are|has|was|builds?|helps?|makes?|provides?))\b/u;
/** What a place already found is cut down by: "remote in the US, excluding Ohio". */
const EXCEPT = /\b(?:excluding|except(?: for| in)?|with the exception of|but not(?: in)?)\b/i;

/** The sentence as it reads, without markdown marks, for matching only: nothing here is returned. */
const plain = (s: string) =>
  s
    .replace(/[*_`[\]]/g, "")
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-•–] /, "")
    .replace(/\bU\.\s?S\.(?:\s?A\.)?/g, "US")
    .replace(/\bU\.\s?K\.?/g, "UK");

/** The words before a match that belong to its clause. */
const clauseBefore = (before: string) => before.split(/[.;:,]|\b(?:but|however|although)\b/).at(-1)!;

/** At most MAX_MATCHES matches, each with a bounded window on both sides. */
function* windows(s: string, pattern: RegExp): Generator<{ match: string; before: string; tail: string }> {
  let n = 0;
  for (const m of s.matchAll(pattern)) {
    if (n++ === MAX_MATCHES) return;
    const end = m.index + m[0].length;
    yield { match: m[0], before: s.slice(Math.max(0, m.index - WINDOW), m.index), tail: s.slice(end, end + WINDOW) };
  }
}

/** How strongly one sentence says where the person must live or may work from. */
export function residenceStrength(sentence: string): ResidenceStrength {
  const s = plain(sentence);
  const soft = CONDITION.test(s) || LEGAL.test(s);
  const perk = FOR_A_WHILE.test(s);
  let best: ResidenceStrength = 0;

  for (const r of RULES) {
    if (r.strength <= best || (soft && !r.firm) || (perk && r.perk)) continue;
    for (const { match, before, tail } of windows(s, r.pattern)) {
      const clause = clauseBefore(before);
      if (DENIED.test(clause + match) || DUTY.test(clause) || PAY.test(before) || PAY_AFTER.test(tail)) continue;
      if (r.company && r.strength < 3 && YOU_HIRE.test(clause)) continue;
      if (!r.company && (OTHERS.test(clause) || OTHERS.test(match.replace(/home[- ]office/i, "")) || (ITSELF.test(match) && WE_ARE.test(before)))) continue;
      if (!r.firm && !r.company && COMPANY_AFTER.test(tail)) continue;
      if (!r.after(tail)) continue;
      best = r.strength;
      break;
    }
  }
  for (const r of soft ? [] : PLACE_FIRST) {
    if (r.strength <= best || r.needs?.test(s) === false) continue;
    for (const { match, before, tail } of windows(s, r.pattern)) {
      // "US only", "EU residents only", "UK-based candidates only": the noun is not the place.
      const place = before
        .replace(/[\s(–-]+$/, "")
        .replace(/[\s-]+(?:based|remote|residents?|citizens?|persons?|candidates?|applicants?|roles?|people|talent|professionals|experts|specialists|employees|hires)$/i, "")
        .replace(/[\s-]+based$/i, "");
      const clause = clauseBefore(before);
      if (DENIED.test(clause) || DUTY.test(clause) || OTHERS.test(clause) || PAY.test(before) || PAY_AFTER.test(tail)) continue;
      if (/^(?:citizen|national|permanent|legal|resident)/i.test(match) && !/ship$|cy$|ce$/i.test(match) && !CITIZEN.test(before)) continue;
      if (!endsNamed(place)) continue;
      best = r.strength;
      break;
    }
  }
  if (best === 2) {
    const cut = EXCEPT.exec(s);
    if (cut && placeAfter(s.slice(cut.index + cut[0].length, cut.index + cut[0].length + WINDOW))) best = 3;
  }
  return best > 1 && VERIFY.test(s) ? 1 : best;
}

export interface ResidenceChunk {
  id: number;
  heading: string;
  text: string;
}

/**
 * The job's passage that says it most strongly, or null. `chunks` in the ad's order: the first wins a
 * tie. The facts passage is left out: this site wrote it, and the match sends it anyway.
 *
 * `next` runs before each passage; false stops there and gives null. The rules never pause by
 * themselves, so this is where the caller lets other work in and gives up at its deadline.
 */
export async function pickResidencePassage<T extends ResidenceChunk>(
  job: { title: string; company: { name: string } },
  chunks: readonly T[],
  next: () => Promise<boolean> = async () => true,
): Promise<T | null> {
  let best: { chunk: T; strength: ResidenceStrength } | null = null;
  for (const chunk of chunks) {
    if (!(await next())) return null;
    if (isFactsPassage(job, { section: sectionOf(chunk.heading), text: chunk.text })) continue;
    let strength: ResidenceStrength = 0;
    for (const { start, end } of splitSentences(chunk.text)) {
      const one = residenceStrength(chunk.text.slice(start, end));
      if (one > strength) strength = one;
      if (strength === 3) break;
    }
    if (strength > (best?.strength ?? 0)) best = { chunk, strength };
    if (strength === 3) break; // nothing later can beat it
  }
  return best?.chunk ?? null;
}
