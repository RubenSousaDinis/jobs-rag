// Types of judge.mjs, for the TypeScript tests (the alarm itself runs as plain JavaScript).

export declare const DEFAULT_MAX_AGE_HOURS: number;
export declare function parseMaxAge(raw: string | undefined): number;
export declare function describeFetchFailure(err: unknown): string;
export interface Verdict {
  ok: boolean;
  reasons: string[];
}
export declare function judgeHealth(status: number, body: unknown, maxAgeHours: number): Verdict;
