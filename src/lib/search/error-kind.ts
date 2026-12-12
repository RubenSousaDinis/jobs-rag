// An error's name or code, for a log line. PR 5b. Never its message: a Postgres message can quote
// the query, and a provider's can quote its response.

export function errorKind(err: unknown): string {
  const e = err as { code?: unknown; name?: unknown } | null;
  const pick = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_]{1,40}$/.test(v) ? v : null);
  return (e && (pick(e.code) ?? pick(e.name))) || "unknown";
}
