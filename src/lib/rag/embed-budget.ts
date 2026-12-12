// How many Voyage tokens a batch will cost, before it is sent. PR 4b; lesson 03.
//
// The free allowance is finite (200M tokens for voyage-4, once per account) and the full corpus
// needs about half of it, so every run that can call Voyage carries a hard token budget and stops
// *before* a batch that would pass it. That needs an estimate of a batch's tokens before the call.
//
// There is no Voyage tokenizer in this repo (it would be a new dependency for one number), so the
// estimate is characters ÷ characters-per-token:
//   - before any real call, 3 characters per token. English prose is about 4 (the chunker's
//     MAX_CHARS comment), so 3 overestimates by about a third: the first batch stops early rather
//     than late;
//   - after each call, the ratio Voyage actually charged so far in this run (`usage.total_tokens`),
//     less a 10% margin. Job ads are a stable kind of text, so the ratio measured on one batch of
//     128 predicts the next one closely.
// The real count always comes from Voyage's response, never from this estimate.

/** Characters per token assumed before any call has been measured. Deliberately low (pessimistic). */
export const PRIOR_CHARS_PER_TOKEN = 3;

/** Margin taken off the measured ratio, so the next batch's estimate errs high. */
export const MEASURED_MARGIN = 0.9;

export class TokenEstimator {
  private chars = 0;
  private tokens = 0;

  /** Characters per token used for the next estimate. */
  get charsPerToken(): number {
    if (this.tokens === 0) return PRIOR_CHARS_PER_TOKEN;
    return (this.chars / this.tokens) * MEASURED_MARGIN;
  }

  estimate(chars: number): number {
    return Math.ceil(chars / this.charsPerToken);
  }

  /** Records what a call really cost, to calibrate the next estimate. */
  observe(chars: number, tokens: number): void {
    if (tokens <= 0) return;
    this.chars += chars;
    this.tokens += tokens;
  }
}

/** A run's token budget: what has been spent, and whether the next batch still fits. */
export class TokenBudget {
  spent = 0;

  constructor(readonly max: number) {
    if (!Number.isInteger(max) || max < 0) throw new Error(`token budget must be a non-negative integer, got ${max}`);
  }

  fits(estimate: number): boolean {
    return this.spent + estimate <= this.max;
  }

  get left(): number {
    return Math.max(0, this.max - this.spent);
  }
}

/** Characters of `inputs`, counted as JavaScript string length (UTF-16 units), as everywhere here. */
export const charsOf = (inputs: readonly string[]) => inputs.reduce((n, s) => n + s.length, 0);
