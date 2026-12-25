// The passage of an ad that says where the person must live or may work from. PR 5ag, lesson 5ag.
//
// Rules, not a model: this runs inside the search service on every request, so it has to be free,
// fast and the same every time. Each sentence of the ad (the match's own splitter, so a hit is a
// sentence the answer can cite) gets a strength:
//   3  a restriction: "must be based in X", "we can only hire in X", "X only"
//   2  where the job is open: "open to candidates in X", "authorised to work in X", "remote within X"
//   1  a weaker sign: "work from anywhere", "Location: X", the US eligibility-check boilerplate
//   0  neither, including the lookalikes: offices, customers, equal-opportunity text, pay notes per
//      country ("X-based roles only: the salary is …"), a perk ("work from anywhere 4 weeks a year")
// The passage holding the strongest sentence wins; on a tie, the first in the ad.
//
// A rule is a pattern that ends where a place should start, and a test of the words there. `named`
// asks the location normaliser for a country or region, for wordings that are common without one.
// `place` also takes any capitalised word, for wordings that are nearly always followed by a place
// ("must be based in Porto"): there is no city list here.
//
// Known limits: English only; one passage per job, so a second one that adds to it is left out;
// time zones are not a place unless capitalised after a strong wording.

import { splitSentences } from "../llm/match/sentences";
import { countriesInText, regionsInText } from "../normalise/location";
import { isFactsPassage } from "./facts";
import { sectionOf } from "./group";

export type ResidenceStrength = 0 | 1 | 2 | 3;

/** Capitalised words that follow "in" or "Location:" in an ad and aren't places: languages first. */
const NOT_A_PLACE =
  /^(?:English|French|German|Spanish|Portuguese|Italian|Dutch|Polish|Japanese|Chinese|Mandarin|Korean|Arabic|Q[1-4]|January|February|March|April|May|June|July|August|September|October|November|December|SaaS|B2B|AI|IT|I|We|You|Remote|Fully|Virtual|Hybrid|On-?site|In-person|Flexible)\b/;

/** Words that may stand between the preposition and the place. */
const LEAD = /^(?:[\s(:,–-]+|(?:the|a|an|any|our|one|either|both|of|greater|continental|mainland|anywhere|in|within|following|these|same|eligible|approved|central|eastern|western|northern|southern)\b)+/;

/** A country or region the normaliser knows. "us" the pronoun and "global" the adjective are not. */
const named = (text: string): boolean => {
  const t = text.replace(/\bus\b|\bglobal(?:ly)?\b/gi, (w) => (w === "US" ? w : " "));
  return regionsInText(t).length > 0 || countriesInText(t).length > 0;
};

/** The few words right after a pattern, up to the end of the clause. */
const clause = (tail: string) => /^[\s(:,–-]*[^.;:)]{0,34}/.exec(tail.replace(/\bU\.\s?S\.(?:\s?A\.)?/g, "US").replace(/\bU\.\s?K\./g, "UK"))![0];
const namedAfter = (tail: string) => named(clause(tail));
const placeAfter = (tail: string) => {
  const rest = tail.replace(LEAD, "");
  if (/^(?:countr(?:y|ies)|states?|provinces?|regions?|locations?)\b/.test(rest)) return true;
  return (/^\p{Lu}/u.test(rest) && !NOT_A_PLACE.test(rest)) || namedAfter(tail);
};

const LIVE =
  "(?:based|located|living|residing|domiciled|live|reside|(?:an? )?(?:permanent |legal )?residents?)(?: and work(?:ing)?)? (?:in|within|near|of|across|inside|outside|anywhere|on the)\\b";
const PEOPLE = "(?:candidates?|applicants?|applications?|people|persons?|talent|anyone|those|individuals|professionals|residents)";
const JOB = "(?:role|position|job|opportunity|vacancy|contract)";

interface Rule {
  strength: 1 | 2 | 3;
  pattern: RegExp;
  after: (tail: string) => boolean;
  /** Kept in a sentence about pay, a condition or equal opportunity: the wording is a requirement by itself. */
  firm?: true;
}

const rule = (strength: 1 | 2 | 3, pattern: string, after: Rule["after"], firm?: true): Rule => ({ strength, pattern: new RegExp(pattern, "gi"), after, firm });

const RULES: readonly Rule[] = [
  rule(3, `\\b(?:must|needs? to|required to|ha(?:ve|s) to|should|expected to)\\b[^.;:]{0,60}?\\b${LIVE}`, placeAfter, true),
  rule(3, `\\b(?:only|unable to|not able to|cannot|can't|can not|do not|don't)\\b[^.;:]{0,30}?\\b(?:hir(?:e|ing)|employ(?:ing)?|recruit(?:ing)?|consider(?:ing)?|accept(?:ing)?)\\b[^.;:]{0,60}?\\b(?:in|from|within|outside|across)\\b`, placeAfter, true),
  rule(3, `\\bonly (?:[a-z]+ ){0,2}?(?:to|for|in|within|from)\\b(?: ${PEOPLE})?(?: (?:who )?(?:${LIVE}|in|from))?`, namedAfter),

  rule(2, `\\b(?:open|available|limited|restricted|seeking|considering|prioriti[sz]ing|accepting|looking for|welcome)\\b[^.;:]{0,40}?\\b${PEOPLE}\\b[^.;:]{0,30}?\\b(?:in|across|within|anywhere|${LIVE})`, placeAfter),
  rule(2, `\\b(?:open|available|limited|restricted|seeking|considering|accepting)\\b[^.;:]{0,40}?\\b${PEOPLE} from\\b`, namedAfter),
  rule(2, `\\b(?!those)${PEOPLE} (?:who )?(?:are )?(?:currently )?${LIVE}`, placeAfter),
  rule(2, `\\b(?:authori[sz](?:ed|ation)|eligible|eligibility|right|permit(?:ted)?|permission|entitled|allowed)\\b (?:[a-z]+ )?(?:to|for) (?:[a-z]+ )?(?:work|employment)\\b[^.;:]{0,30}?\\b(?:in|within|for)\\b`, placeAfter),
  rule(2, `\\bwork (?:permit|visa|authori[sz]ation) (?:in|for)\\b`, placeAfter),
  rule(2, `\\bremote(?:ly)?\\b(?:[\\s,:()–—-]+(?:work|working|working from|${JOB}|opportunity|but|and|is|fully|only|anywhere|based|located|open|to|within|in|from|across|throughout|the)\\b){0,5}[\\s,:()/|·•–—-]+(?=\\S)`, (t) => named(t.replace(LEAD, "").split(/\s+/, 3).join(" "))),
  rule(2, `\\b(?:work|working|live|living|located|based|be|hire|hiring|remote|remotely)\\b[^.;:]{0,30}?\\banywhere (?:in|within|across|outside)(?: of)?\\b(?! the world)`, placeAfter),
  rule(2, `\\b${JOB}\\b[^.;:]{0,40}?\\b(?:based|located|open|performed|done|available|remote|remotely)\\b[^.;:]{0,20}?\\b(?:in|within|from|across|to)\\b`, placeAfter),
  rule(2, `^(?:currently |already |must be )?${LIVE}`, placeAfter),
  rule(2, `\\byou(?:'re| are)?(?: currently| already)? ${LIVE}`, placeAfter),
  rule(2, `\\band (?:currently )?based in\\b`, namedAfter),
  rule(2, `\\bwe(?:'re| are)?(?: can| also| currently| are able to| only)? (?:hire|hiring|employ)\\b[^.;:]{0,30}?\\b(?:in|from|within|across)\\b`, namedAfter),

  rule(2, `\\bwork (?:remotely )?from\\b(?! anywhere)`, namedAfter),
  rule(1, `\\bhire (?:[a-z]+ )?regardless of (?:location|where)\\b`, () => true),
  rule(1, `\\b(?:work|working|live|based|remotely) (?:[a-z]+ ){0,2}?(?:from )?anywhere\\b(?! else)`, () => true),
  rule(1, `^(?:[a-z]+ )?locations? ?[:–-]`, placeAfter),
];

/** "US work permit", "must be a US citizen": the place comes first. */
const PLACE_FIRST: readonly { strength: 2 | 3; pattern: RegExp; back: number; needs?: RegExp }[] = [
  { strength: 3, pattern: /\b(?:residents?|citizens?|nationals)\b/gi, back: 3, needs: /\b(?:must|required to|needs? to|ha(?:ve|s) to|only)\b/i },
  { strength: 3, pattern: /\bonly\b/gi, back: 3 },
  { strength: 2, pattern: /-based(?=$|[,;)])/gi, back: 3, needs: /^(?:[^\s,;]+ ){0,2}[^\s,;]+-based\b/i },
  { strength: 2, pattern: /\b(?:work (?:authori[sz]ation|permit|visa)|remote)\b/gi, back: 1 },
];

/** The company, its people or its customers, close before the match: they are who is in the place. */
const OTHERS =
  /\b(?:data|servers?|customers?|clients?|users?|patients?|vendors?|suppliers?|partners?|equipment|offices?|headquarter(?:s|ed)|hq|teams?|company|startup|business|colleagues|employees|portfolio|investors|founded)\b[^.;,]{0,30}$/i;
const WE_ARE = /\b(?:we|company|studio|agency)(?: are|'re| is)(?: a| an)?[^.;,]{0,20}$/i;
const PAY = /\b(?:salary|salaries|compensation|pay|ote|insurance|bonus|stipend|benefits)\b/i;
const CONDITION = /\b(?:if|when|whether) (?:you|candidates|applicants)\b|^for (?:all |any )?(?:candidates|applicants|jobs|roles|positions|those|residents|employees)\b/i;
const LEGAL = /\b(?:regardless of (?!location|where)|without regard|national origin\b|equal[ -](?:opportunity|employment)|protected|discriminat\w*|accommodations?|criminal|arrest|fair chance|privacy)\b/i;
const FOR_A_WHILE = /\b(?:weeks?|days?|months?)\b/i;
const VERIFY = /\bverif(?:y|ication)\b/i;
/** "Based in Berlin, we build …": the company again, this time after the place. */
const COMPANY_AFTER = /^[^.;]{0,60}?, (?:we|our|the (?:company|team)|\p{Lu}[\p{L}\d]* (?:is|are|has|was|builds?|helps?|makes?|provides?))\b/u;

/** The sentence as it reads, without markdown marks, for matching only: nothing here is returned. */
const plain = (s: string) =>
  s
    .replace(/[*_`[\]]/g, "")
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-•–] /, "");

/** How strongly one sentence says where the person must live or may work from. */
export function residenceStrength(sentence: string): ResidenceStrength {
  const s = plain(sentence);
  const soft = PAY.test(s) || CONDITION.test(s) || LEGAL.test(s);
  let best: ResidenceStrength = 0;
  const found = (strength: 1 | 2 | 3) => {
    const capped = strength > 1 && VERIFY.test(s) ? 1 : strength;
    if (capped > best) best = capped;
  };

  for (const r of RULES) {
    if (r.strength <= best || (soft && !r.firm)) continue;
    for (const m of s.matchAll(r.pattern)) {
      const before = s.slice(0, m.index);
      const tail = s.slice(m.index + m[0].length);
      if (OTHERS.test(before) || (!r.firm && (OTHERS.test(m[0]) || FOR_A_WHILE.test(s) || WE_ARE.test(before) || COMPANY_AFTER.test(tail)))) continue;
      if (!r.after(tail)) continue;
      found(r.strength);
      break;
    }
  }
  if (soft) return best;
  for (const r of PLACE_FIRST) {
    if (r.strength <= best || r.needs?.test(s) === false) continue;
    for (const m of s.matchAll(r.pattern)) {
      // "US only", "EU residents only", "UK-based candidates only": the noun is not the place.
      const before = s
        .slice(Math.max(0, m.index - 60), m.index)
        .replace(/[\s(–-]+$/, "")
        .replace(/[\s-]+(?:based|remote|residents?|citizens?|candidates?|applicants?|roles?)$/i, "")
        .replace(/[\s-]+based$/i, "");
      if (OTHERS.test(before)) continue;
      const words = before.split(/[\s/,(]+/).slice(-r.back);
      if (!words.some((_, i) => i < r.back && named(words.slice(-(i + 1)).join(" ")))) continue;
      found(r.strength);
      break;
    }
  }
  return best;
}

export interface ResidenceChunk {
  id: number;
  heading: string;
  text: string;
}

/**
 * The job's passage that says it most strongly, or null. `chunks` in the ad's order: the first wins a
 * tie. The facts passage is left out: this site wrote it, and the match sends it anyway.
 */
export function pickResidencePassage<T extends ResidenceChunk>(job: { title: string; company: { name: string } }, chunks: readonly T[]): T | null {
  let best: { chunk: T; strength: ResidenceStrength } | null = null;
  for (const chunk of chunks) {
    if (isFactsPassage(job, { section: sectionOf(chunk.heading), text: chunk.text })) continue;
    let strength: ResidenceStrength = 0;
    for (const { start, end } of splitSentences(chunk.text)) {
      const one = residenceStrength(chunk.text.slice(start, end));
      if (one > strength) strength = one;
    }
    if (strength > (best?.strength ?? 0)) best = { chunk, strength };
  }
  return best?.chunk ?? null;
}
