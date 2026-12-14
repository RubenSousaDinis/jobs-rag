// The Messages API response, as far as the CV match reads it. PR 10a.
//
// Written by hand, from before the SDK was a dependency (PR 9b added it, in
// src/lib/llm/anthropic.ts); the SDK's `BetaMessage` and `Message` satisfy this shape structurally,
// checked by the compiler in src/lib/llm/anthropic.test.ts (PR 10b; it found that an iteration's
// model may be null, prices.ts). Every field the code reads is optional or nullable where
// the API may leave it out, and the readers check types at run time: an answer can come from a
// replay recording or a fake, and nothing here may throw on an odd one.
//
// Field names from Anthropic's docs, read 2026-12-13:
//   - search_result_location citations (build-with-claude/search-results, "Citation fields"):
//     type, source, title, cited_text, search_result_index, start_block_index, end_block_index.
//   - fallback blocks (build-with-claude/refusals-and-fallback, "What the response contains"):
//     { type: "fallback", from: { model }, to: { model }, trigger: { type: "refusal", category } }.
//   - stop_details on a refusal: { type: "refusal", category, explanation }.

import type { LlmResponse } from "../budget";
import type { LlmUsage } from "../prices";

export interface SearchResultCitation {
  type: string;
  source?: string;
  title?: string | null;
  cited_text?: string;
  search_result_index?: number;
  start_block_index?: number;
  end_block_index?: number;
}

export interface MatchContentBlock {
  type: string;
  text?: string;
  citations?: readonly SearchResultCitation[] | null;
  /** On `fallback` blocks. */
  from?: { model?: string } | null;
  to?: { model?: string } | null;
  trigger?: { type?: string; category?: string | null } | null;
}

export interface MatchResponse extends LlmResponse {
  model: string;
  usage: LlmUsage;
  stop_reason: string | null;
  stop_details?: { type?: string; category?: string | null; explanation?: string | null } | null;
  content: readonly MatchContentBlock[];
}
