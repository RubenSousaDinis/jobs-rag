import type { Sql } from "postgres";
import { connect } from "../../db/client";
import { candidateTiers, tierSize } from "../search";
const tiers = candidateTiers([{ word: "engin", df: 0.05 }, { word: "python", df: 0.02 }, { word: "kubernet", df: 0.005 }]);
/** Leaves the word index half-moved: state 1 = "engin"+"kubernet" moved (tiers 6, 58), 2 = "python" too (12, 92). */
export async function freeze(sql: Sql, url: string, state: 1 | 2): Promise<void> {
  await sql`alter table chunks set (autovacuum_enabled = false)`;
  const want = state === 1 ? 58 : 92, v = connect(url, { max: 1 });
  try {
    await v.sql`select set_config('vacuum_cost_delay','1',false), set_config('vacuum_cost_limit','1',false)`;
    const [b] = await v.sql<{ pid: number }[]>`select pg_backend_pid() pid`;
    const vac = v.sql`vacuum (index_cleanup on) chunks`.then(() => "finished", () => "cancelled");
    let size = 0; const t0 = Date.now();
    while (size < want && Date.now() - t0 < 60_000) size = (await sql.begin((t) => tierSize(t as unknown as Sql, tiers[1]!)))!;
    await sql`select pg_cancel_backend(${b!.pid})`;
    console.log(`[freeze] tier 2 size ${size}, vacuum ${await vac}, ${Date.now() - t0} ms`);
  } finally { await v.close(); }
}
