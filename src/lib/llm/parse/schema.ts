// The query → filters output (spec §8), twice from the same closed lists: as the JSON schema the
// model is constrained to, and as the zod schema its answer is re-validated with. PR 9a, lesson 10.
//
// The enums come from src/lib/normalise/enums.ts, the lists the normalisers produce and the search
// filters accept. Nothing here retypes a value, so a list that changes there changes the request,
// the prompt and the validation together.
//
// Why validate again when the API already constrains the output to the schema: the answer may not
// come from the live API (a replay recording, a fake, a future model), and a refusal or a cut-off
// answer is not bound by the schema at all. What reaches SQL must not depend on the API keeping
// its promise.

import { z } from "zod";
import { EMPLOYMENT_TYPES, FUNCTIONS, REGIONS, SENIORITIES, WORKPLACES } from "../../normalise/enums";
import { MAX_QUERY_CHARS } from "../../rag/filters";

/** The enum fields of `filters`, each with the closed list it is checked against. */
export const ENUM_FIELDS = {
  workplace: WORKPLACES,
  regions: REGIONS,
  seniority: SENIORITIES,
  function: FUNCTIONS,
  employment_type: EMPLOYMENT_TYPES,
} as const;
export type EnumField = keyof typeof ENUM_FIELDS;

const stringArray = { type: "array", items: { type: "string" } } as const;
const enumArray = (values: readonly string[]) => ({ type: "array", items: { type: "string", enum: [...values] } });

/**
 * The JSON schema sent as `output_config.format.schema`. Structured outputs require
 * `additionalProperties: false` and every property listed in `required` on each object, and do
 * not support length or range constraints (claude-api reference, shared/tool-use-concepts.md,
 * "JSON Schema Limitations"); those limits live in the zod schema below instead.
 */
export const PARSE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["semantic_query", "keywords", "filters", "not_filterable"],
  properties: {
    semantic_query: { type: "string", description: "The query minus the parts that became filters." },
    keywords: { ...stringArray, description: "Exact terms worth matching literally." },
    filters: {
      type: "object",
      additionalProperties: false,
      required: [
        "workplace",
        "countries",
        "regions",
        "salary_min",
        "seniority",
        "function",
        "employment_type",
        "posted_within_days",
        "companies",
      ],
      properties: {
        workplace: enumArray(ENUM_FIELDS.workplace),
        countries: { ...stringArray, description: "ISO 3166-1 alpha-2 codes." },
        regions: enumArray(ENUM_FIELDS.regions),
        salary_min: {
          anyOf: [
            {
              type: "object",
              additionalProperties: false,
              required: ["amount", "currency"],
              properties: {
                amount: { type: "number", description: "Per year, in the currency the user named." },
                currency: { type: "string", description: "ISO 4217 code." },
              },
            },
            { type: "null" },
          ],
        },
        seniority: enumArray(ENUM_FIELDS.seniority),
        function: enumArray(ENUM_FIELDS.function),
        employment_type: enumArray(ENUM_FIELDS.employment_type),
        posted_within_days: { anyOf: [{ type: "integer" }, { type: "null" }] },
        companies: { ...stringArray, description: "Company names as the user wrote them." },
      },
    },
    not_filterable: { ...stringArray, description: "Constraints the user stated that no filter covers." },
  },
} as const;

// Sizes: generous for a real answer, small enough that a runaway one is rejected, not stored.
// The 50-values and 100-characters limits are parseSearchRequest's own (filters.ts), so a list
// that passes here can't make the search's validation throw.
const MAX_LIST = 50;
const item = z.string().max(100);
const list = z.array(item).max(MAX_LIST);

/**
 * The model's answer, re-validated. Enum fields are plain string lists here on purpose: an unknown
 * value is dropped and reported by `dropUnknownEnums`, not a reason to throw the whole parse away.
 * Anything else of the wrong shape (a missing field, a number where a list should be) is invalid.
 */
export const parseOutputSchema = z.object({
  semantic_query: z.string().max(MAX_QUERY_CHARS),
  keywords: z.array(item).max(20),
  filters: z.object({
    workplace: list,
    countries: list,
    regions: list,
    salary_min: z.object({ amount: z.number(), currency: z.string().max(10) }).nullable(),
    seniority: list,
    function: list,
    employment_type: list,
    posted_within_days: z.number().nullable(),
    companies: list,
  }),
  not_filterable: z.array(z.string().max(200)).max(20),
});

export type RawParseOutput = z.infer<typeof parseOutputSchema>;

/** A validated answer: every enum value is in its closed list. */
export interface ParseOutput extends Omit<RawParseOutput, "filters"> {
  filters: Omit<RawParseOutput["filters"], EnumField> & {
    workplace: (typeof WORKPLACES)[number][];
    regions: (typeof REGIONS)[number][];
    seniority: (typeof SENIORITIES)[number][];
    function: (typeof FUNCTIONS)[number][];
    employment_type: (typeof EMPLOYMENT_TYPES)[number][];
  };
}

/** Removes every enum value not in its closed list; each removal is reported as `field: "value"`. */
export function dropUnknownEnums(raw: RawParseOutput): { output: ParseOutput; dropped: string[] } {
  const dropped: string[] = [];
  const keep = <T extends string>(field: EnumField, values: readonly string[]): T[] => {
    const allowed = ENUM_FIELDS[field] as readonly string[];
    const out: T[] = [];
    for (const v of values) {
      if (!allowed.includes(v)) dropped.push(`${field}: ${JSON.stringify(v)}`);
      else if (!out.includes(v as T)) out.push(v as T);
    }
    return out;
  };
  const f = raw.filters;
  return {
    output: {
      ...raw,
      filters: {
        ...f,
        workplace: keep("workplace", f.workplace),
        regions: keep("regions", f.regions),
        seniority: keep("seniority", f.seniority),
        function: keep("function", f.function),
        employment_type: keep("employment_type", f.employment_type),
      },
    },
    dropped,
  };
}
