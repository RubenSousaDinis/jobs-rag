// Types of alarm.mjs, for the TypeScript tests (the alarm itself runs as plain JavaScript).

export declare const TIMEOUT_MS: number;
export declare const RETRY_AFTER_MS: number;
export declare function healthUrl(raw: string | undefined): { url: URL; error?: undefined } | { error: string; url?: undefined };
export interface AlarmDeps {
  env: Record<string, string | undefined>;
  fetch: typeof globalThis.fetch;
  print: (line: string) => void;
  appendSummary?: (markdown: string) => void;
  sleep: (ms: number) => Promise<void>;
}
export declare function runAlarm(deps: AlarmDeps): Promise<number>;
export declare const SEARCH_RETRY_AFTER_MS: number;
export declare function runSearchAlarm(deps: AlarmDeps): Promise<number>;
