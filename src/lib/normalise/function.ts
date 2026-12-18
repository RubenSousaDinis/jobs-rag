// Job function (engineering, sales, ...) from title, department and team. PR 2a; lesson 01.
//
// `department` alone can't be the filter: it is free text, 88 distinct values in 940 jobs (spec §4,
// measured). The title is the most specific signal, so it is read first; the department and then
// the team only decide when the title matches no rule. `other` when nothing matches.
//
// Within one text the first matching rule wins, so compound roles come before the words they
// contain: a Product Designer is design, not product; a Solutions Engineer is sales, not
// engineering; a Data Engineer is data.

import type { JobFunction } from "./enums";

type Rule = readonly [RegExp, JobFunction];

/** Roles whose words point at another function than they belong to. */
const COMPOUND_RULES: readonly Rule[] = [
  [/\b(?:solutions?|sales|pre-?sales)\s+(?:engineer|engineering|consultant|architect)\b/i, "sales"],
  [/\b(?:sales|business) development\b/i, "sales"],
  [/\b(?:revenue|sales|gtm|go[- ]to[- ]market)\s+(?:operations|ops)\b|\brevops\b/i, "sales"],
  [/\b(?:support|customer success|customer)\s+engineer/i, "customer"],
  [/\b(?:product|ux|ui|ui\/ux|ux\/ui|visual|interaction|brand|graphic|motion|web)\s+designer\b/i, "design"],
  [/\b(?:creative|art|design)\s+director\b|\bux\s+research/i, "design"],
  [/\b(?:product|growth|performance|lifecycle)\s+(?:marketing|marketer)\b|\bmarketing\s+(?:operations|ops)\b/i, "marketing"],
  [/\b(?:developer relations|devrel|developer advocate|developer evangelist)\b/i, "marketing"],
  [/\b(?:account executive|account manager|account director)\b/i, "sales"],
  [/\bproduct\s+(?:manager|owner|lead|leader|management)\b/i, "product"],
  [/\bquant(?:itative)?\s+(?:trader|trading|research\w*|analyst)\b|\btrader\b|\btrading\s+(?:analyst|operations)\b/i, "finance"],
  [/\b(?:people|hr)\s+(?:operations|ops|partner|business partner)\b/i, "people"],
  [/\b(?:security|it)\s+(?:operations|ops)\b/i, "engineering"],
  [/\btechnical program manager\b|\bTPM\b/i, "engineering"],
  [
    /\b(?:data|analytics|bi|business intelligence)\s+(?:engineer|engineering|scientist|science|analyst|analytics|platform)\b|\b(?:machine learning|deep learning|ml|mlops|ai|llm|nlp|computer vision|research|applied)\s+(?:engineer|engineering|scientist|researcher|research)\b|\bdata scien/i,
    "data",
  ],
  [/\b(?:product|growth|ui|ux|design|design systems?|frontend|front-end|web)\s+(?:engineer|engineering|developer)\b/i, "engineering"],
  [/\b(?:operations|strategy|bizops)\s+analyst\b/i, "operations"],
  [/\bproduct\s+(?:analyst|analytics)\b/i, "data"],
  [/\bfinancial analyst|\bfinance analyst|\bfp&a\b/i, "finance"],
];

/** One function per rule, checked after the compounds. */
const SINGLE_RULES: readonly Rule[] = [
  [/\b(?:legal|counsel|attorney|lawyer|paralegal|compliance|privacy (?:counsel|officer|manager)|contracts?\s+manager|regulatory)\b/i, "legal"],
  [/\b(?:finance|financial|accountant|accounting|controller|tax|treasury|payroll|bookkeep\w*|audit\w*|accounts (?:payable|receivable)|billing|investment|investor relations|cfo)\b/i, "finance"],
  [/\b(?:recruit\w*|talent acquisition|talent partner|sourcer|sourcing|people|human resources|hr|hrbp|learning (?:and|&) development|total rewards|compensation (?:and|&) benefits)\b/i, "people"],
  [/\b(?:nurse|nursing|rn|lpn|physician|doctor|clinician|clinical|therapist|pharmacist|dentist|dental|medical|psychologist|psychiatrist|caregiver|dietitian|patient|healthcare|health care|care coordinator|veterinar\w*)\b/i, "healthcare"],
  [/\b(?:retail|store|cashier|barista|shop|merchandis\w*|sales associate|stylist|boutique)\b/i, "retail"],
  [/\b(?:design|designer|ux|ui|illustrator|user research\w*)\b/i, "design"],
  [/\b(?:marketing|marketer|growth|seo|sem|content|brand|communications|comms|public relations|pr|social media|community|demand gen\w*|events?|copywriter|writer)\b/i, "marketing"],
  [/\b(?:sales|account executive|ae|sdr|bdr|account manager|account director|partnerships?|business development|revenue|deal desk|channel|commercial|gtm|go[- ]to[- ]market)\b/i, "sales"],
  [/\b(?:customer|support|success|cx|implementation|onboarding|client services|service desk|help ?desk)\b/i, "customer"],
  [/\b(?:data|analytics|analyst|machine learning|ml|research scientist|scientist|statistic\w*|insights)\b/i, "data"],
  [/\b(?:engineer\w*|developer|software|swe|devops|sre|site reliability|infrastructure|platform|backend|back-end|frontend|front-end|full[- ]?stack|mobile|ios|android|qa|quality assurance|test automation|security|infosec|ciso|architect|firmware|hardware|embedded|robotics|cto|r&d|technical lead|tech lead|programmer)\b/i, "engineering"],
  // After engineering: a "Software Engineer – AI Agents" builds software; an "AI Strategist" with
  // no other signal is closest to data/ML.
  [/\b(?:ai|llm|genai)\b/i, "data"],
  [/\b(?:product)\b/i, "product"],
  [/\b(?:operations|ops|office|administrat\w*|admin|assistant|chief of staff|logistics|supply chain|procurement|facilities|workplace|it|program manager|programme manager|project manager|strategy|bizops|general manager|warehouse|technician|fleet|g&a)\b/i, "operations"],
];

const RULES: readonly Rule[] = [...COMPOUND_RULES, ...SINGLE_RULES];

function classify(text: string | null | undefined): JobFunction | null {
  if (!text) return null;
  for (const [pattern, fn] of RULES) if (pattern.test(text)) return fn;
  return null;
}

export interface FunctionInput {
  title: string;
  department?: string | null;
  team?: string | null;
}

export function normaliseFunction(input: FunctionInput): JobFunction {
  return functionFromTitle(input.title) ?? classify(input.department) ?? classify(input.team) ?? "other";
}

/** The function the title alone decides, or null: lets the results note say where a function came from. */
export function functionFromTitle(title: string): JobFunction | null {
  return classify(title);
}
