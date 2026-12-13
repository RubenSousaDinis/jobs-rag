// The Messages API request for query → filters, as one pure function (spec §8). PR 9a, lesson 10.
//
// Parameter names from the claude-api reference (Claude Code skill, read 2026-12-13):
//   - output_config.format = { type: "json_schema", schema }: shared/model-migration.md, the
//     prefill-replacement table ("output_config: { format: { type: 'json_schema', schema: SCHEMA } }"),
//     and shared/tool-use-concepts.md § Structured Outputs, which lists Claude Haiku 5.5 as supported.
//   - output_config.effort = "low": SKILL.md § Thinking & Effort ("inside output_config, not
//     top-level"); Haiku 5.5's default is medium, so it is set explicitly.
//   - No `thinking` field: on Haiku 5.5 thinking is adaptive by default and effort is the lever
//     (shared/model-migration.md § Migrating to Claude Haiku 5.5). Thinking tokens count toward
//     max_tokens, so a cut-off answer is handled (stop_reason "max_tokens" → invalid output).
//   - No `temperature`: non-default sampling parameters return a 400 on Haiku 5.5 (same section).
//   - No `fallbacks`: Haiku 5.5 has no server-side refusal fallback, and a list of fallback models
//     returns a 400 (same section, § Safeguards). The budget also refuses `fallbacks` (budget.ts).
//
// Spec §8 says "via client.messages.parse() + zod". The budget's client interface is
// `messages.create` (budget.ts), and the reference names output_config.format on create as the
// canonical API-level parameter, so this sends that and validates with zod itself (map.ts).

import type { LlmParams, LlmResponse } from "../budget";
import type { LlmUsage } from "../prices";
import { PARSE_SYSTEM_PROMPT, wrapQuery } from "./prompt";
import { PARSE_JSON_SCHEMA } from "./schema";

export const PARSE_MODEL = "claude-haiku-5-5";
export const PARSE_MAX_TOKENS = 1_024;

export interface ParseRequest extends LlmParams {
  model: string;
  max_tokens: number;
  system: string;
  messages: [{ role: "user"; content: string }];
  output_config: {
    effort: "low";
    format: { type: "json_schema"; schema: typeof PARSE_JSON_SCHEMA };
  };
}

/**
 * The response, as far as this step reads it. Written by hand because the SDK is not a dependency
 * yet (PR 9b adds it with src/lib/llm/anthropic.ts); the SDK's `Message` type is meant to satisfy
 * this shape structurally. Content blocks are read by `type`: a Haiku 5.5 answer can start with a
 * `thinking` block.
 */
export interface ParseResponse extends LlmResponse {
  model: string;
  usage: LlmUsage;
  stop_reason: string | null;
  stop_details?: { type?: string; category?: string | null; explanation?: string | null } | null;
  content: readonly { type: string; text?: string }[];
}

/** The request for one query. The query must already be normalised (parse-query.ts does it). */
export function buildParseRequest(query: string): ParseRequest {
  return {
    model: PARSE_MODEL,
    max_tokens: PARSE_MAX_TOKENS,
    system: PARSE_SYSTEM_PROMPT,
    messages: [{ role: "user", content: wrapQuery(query) }],
    output_config: {
      effort: "low",
      format: { type: "json_schema", schema: PARSE_JSON_SCHEMA },
    },
  };
}
