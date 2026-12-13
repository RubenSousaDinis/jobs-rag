// `server-only` is resolved by Next itself (next/dist/compiled/server-only), not installed as a
// package, so TypeScript needs its name declared. PR 7.
declare module "server-only";
