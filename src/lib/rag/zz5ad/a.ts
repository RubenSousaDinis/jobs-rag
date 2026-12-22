import { connect, createTestDatabase, loadFixtureCorpus, show } from "./probe";
const db = await createTestDatabase("p5ad");
try {
  await db.sql`alter table chunks set (autovacuum_enabled = false)`;
  await loadFixtureCorpus(db.sql);
  await show(db.sql, "fresh, no analyze, pending list", true);
  await db.sql`analyze chunks`; await show(db.sql, "analyzed only");
  await db.sql`vacuum analyze chunks`; await show(db.sql, "vacuum analyzed", true);
  await db.sql`update chunks set id = id + 10000000`;
  await show(db.sql, "every row dead once, stats old");
  await db.sql`analyze chunks`; await show(db.sql, "same, analyzed", true);
  const o = connect(db.url, { max: 1 });
  await o.sql.begin("isolation level repeatable read", async (s) => { await s`select 1`;
    await db.sql`update chunks set id = id + 10000000`; await db.sql`vacuum analyze chunks`; await show(db.sql, "snapshot held + vacuum"); });
  await o.close();
} finally { await db.drop(); }
