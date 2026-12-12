// Seniority from the job title, by rules. PR 2a; lesson 01.
//
// Null when the title doesn't say: guessing would make the seniority filter lie (spec §4 measured
// 62% of titles with no seniority word). The idea is ported from fafo's sweep; the code is new.
//
// Order matters. The first rule that matches wins, so the more specific signal goes first:
// "Product Manager Intern" is an intern, "Senior Engineering Manager" a manager, "Senior Staff
// Engineer" staff.

import type { Seniority } from "./enums";

/**
 * Phrases that contain a seniority word without meaning a level. Removed before the rules run:
 * a Chief of Staff is not an executive or a staff engineer, Lead Generation is not a lead.
 */
const NOT_A_LEVEL = [
  /\bchief of staff\b/gi,
  // A flat title some companies give every engineer, not the staff level.
  /\bmember of (?:the )?technical staff\b/gi,
  /\bstaff accountant\b/gi,
  /\blead gen(?:eration)?\b/gi,
  // "Executive Assistant to the CEO" assists the level it names; drop everything from there on.
  /\bexecutive assistant\b.*$/gi,
  /\bassistant to\b.*$/gi,
  // A customer segment, not a level: "Mid-Market Account Executive".
  /\bmid[- ]market\b/gi,
];

/**
 * "Manager" is a level only when the title says it manages people: "Engineering Manager",
 * "Manager, Accounting", "Senior Manager of Renewals". Most other "X Manager" titles are individual
 * roles (Product, Account, SEO, Partnerships Manager): on the real sample, matching every
 * "manager" tagged 50 of 502 jobs, about half of them individual contributors.
 */
const PEOPLE_MANAGER =
  /^(?:senior\s+|sr\.?\s+)?manager\b|\b(?:engineering|team|people|sales|support|store|general|area|regional|district|country|development|qa|design|data science|analytics|research|security)\s+manager\b/i;

const RULES: readonly (readonly [RegExp, Seniority])[] = [
  [/\b(?:intern|internship|interns|werkstudent(?:in)?|working student|apprentice(?:ship)?|trainee|co-?op|stagiaire|praktikant(?:in)?|praktikum|tirocinio|tirocinante|estagi[aá]ri[oa]|est[aá]gio|becari[oa]|pasante)\b/i, "intern"],
  [/\b(?:chief|ceo|cto|cfo|coo|cmo|cpo|cro|ciso|cio|vp|svp|evp|vice[- ]president|head of|head,|president)\b/i, "executive"],
  [/\bhead\s+(?:-|–|—)/i, "executive"],
  [/\bdirector\b/i, "director"],
  [PEOPLE_MANAGER, "manager"],
  [/\bprincipal\b/i, "principal"],
  [/\bstaff\b/i, "staff"],
  [/\b(?:lead|leader|tech lead|team lead)\b/i, "lead"],
  [/\b(?:senior|sr\.?|snr)(?=\s|\/|,|-|$)/i, "senior"],
  [/\b(?:III|IV|V)\s*(?:$|[,(\-–—|])/, "senior"],
  [/\b(?:mid|mid-level|midlevel|intermediate|medior)\b/i, "mid"],
  [/\bII\s*(?:$|[,(\-–—|])/, "mid"],
  [/\b(?:junior|jr\.?|entry[- ]level|early[- ]career|graduate|new grad)(?=\s|\/|,|-|$)/i, "junior"],
  [/\bI\s*(?:$|[,(\-–—|])/, "junior"],
];

export function normaliseSeniority(title: string): Seniority | null {
  let text = title;
  for (const phrase of NOT_A_LEVEL) text = text.replace(phrase, " ");
  text = text.trim();

  for (const [pattern, level] of RULES) if (pattern.test(text)) return level;
  return null;
}
