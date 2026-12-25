// The fixed words around a reading of the sentence (design 10 handoff 3.3, 3.4, 3.6, 3.7). PR 9c.
// Pure, no server imports: the client components that keep a reading after a change by hand use
// them too. The words built from data are in reading.ts.

export const READING_WORDS = {
  heading: "How your sentence was read",
  readNote: "A small model reads the sentence once and returns values from closed lists. Changing a chip afterwards searches again and calls no model.",
  notReadNote: "The search ran on all your words, with no filter on.",
  jsonHeading: "What the model read, as JSON",
  jsonNote: "The model’s answer after validation: a value outside the closed lists is dropped before the search runs. Shown as plain text, never as HTML.",
  jsonCachePrefix: "Read from the cache: this sentence was read before, so no model was called. ",
  exactly: "The search ran with exactly these filters.",
  changed: "Changed by hand after the reading.",
  noFilter: "No filter is on. Shown as plain text, never as HTML.",
  editedNote: "filters changed by hand, no model call",
  handNote: "filters set by hand",
  closingPrefix: "The model reads the sentence first; the search runs with what it returned. ",
  legendModel: "read from your sentence",
  legendWide: ". Wrong? Switch it off, or change it under Filter.",
  legendHand: "set by hand",
  chipSuffix: ", read from your sentence",
  readingStage: "Reading your sentence",
  readingThen: "then searching the jobs",
} as const;

/** While the page asks once more for a search the service didn't answer (PR 7j). */
export const RETRY_WORDS = {
  stage: "Still trying",
  then: "the search service did not answer, so this page is asking once more",
} as const;
