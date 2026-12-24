// Types of contents.mjs, for the TypeScript tests (the workflow runs it as plain JavaScript).

export declare const APP_TOP_LEVEL: string[];
export declare function pathProblem(file: string): string | null;
export interface ImageConfig {
  config?: { Env?: string[]; Labels?: Record<string, string>; Cmd?: string[]; Entrypoint?: string[] };
  history?: { created_by?: string; comment?: string; empty_layer?: boolean }[];
}
export declare function configProblems(config: ImageConfig): string[];
export declare function gitBlobHash(content: Buffer): string;
export interface Inspection {
  problems: string[];
  layers: { files: number; compressed: number; from: string }[];
  top: Map<string, number>;
}
export declare function inspectImage(tarFile: string, repo: string): Promise<Inspection>;
