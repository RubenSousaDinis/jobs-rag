// `pnpm text:sql "<query>" [all]`: the text side's statements for a query, with their parameters
// written in, ready to paste into a read-only diagnostic file (PR 5h). Runs them once against the
// database at DATABASE_URL with search_path "scale, public" (the stand-in) unless TEXT_SQL_PATH
// says otherwise, and prints each statement as Postgres received it. "all": every stem, the
// dropped ones too, as the CTO's 92.7 s measurement did. Read-only: no key, no API call.

import postgres from "postgres";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { parseSearchRequest } from "../src/lib/rag/filters";
import { queryTerms, textSide } from "../src/lib/rag/search";

const literal = (v: unknown): string => {
  if (v === null) return "null";
  if (Array.isArray(v)) return `'{${v.map((x) => JSON.stringify(String(x))).join(",")}}'`;
  return `'${String(v).replace(/'/g, "''")}'`;
};

async function main(): Promise<void> {
  const [query, words] = process.argv.slice(2);
  if (!query) throw new Error('usage: pnpm text:sql "<query>" [all]');
  const statements: string[] = [];
  const sql = postgres(resolveDatabaseUrl(process.env), {
    max: 1,
    connection: { search_path: process.env.TEXT_SQL_PATH ?? "scale, public" },
    debug: (_conn, text, params) => {
      // Parameters inlined in reverse so $10 is replaced before $1.
      let out = text;
      for (let i = params.length; i >= 1; i--) out = out.split(`$${i}`).join(literal(params[i - 1]));
      statements.push(out.replace(/\n\s*\n/g, "\n"));
    },
  });
  try {
    const terms = await queryTerms(sql, query);
    const chosen = words === "all" ? [...terms.kept, ...terms.dropped] : terms.kept;
    statements.length = 0;
    await textSide(sql, chosen, parseSearchRequest({ query: "x" }).request.filters, new Date());
    for (const s of statements) console.log(`${s.trim()};\n`);
  } finally {
    await sql.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
