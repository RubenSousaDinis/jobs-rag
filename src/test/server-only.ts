// Stands in for the `server-only` marker under vitest. PR 7.
//
// Next resolves `import "server-only"` itself (an empty module for server code, a build error for
// client code); vitest has no such alias, so tests load this empty file instead.
export {};
