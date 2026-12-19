// Types of judge.mjs, for the TypeScript tests (the alarm itself runs as plain JavaScript).

export declare const DEFAULT_MAX_AGE_HOURS: number;
export declare function parseMaxAge(raw: string | undefined): number;
export declare function describeFetchFailure(err: unknown): string;
export interface Verdict {
  ok: boolean;
  reasons: string[];
}
export declare function judgeHealth(status: number, body: unknown, maxAgeHours: number): Verdict;
export declare const DEFAULT_MAX_MS: number;
export declare function parseMaxMs(raw: string | undefined): number;
export interface SearchVerdict extends Verdict {
  /** Asking again can't change it (a refused secret). */
  final: boolean;
}
export declare function judgeSearchProbe(status: number, body: unknown, maxMs: number): SearchVerdict;
