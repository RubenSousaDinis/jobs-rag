// The page_loads table: one more load, and what the script reads. PR 13e, #10.

import type { Sql } from "postgres";
import { REFERRER, type PageLoad } from "./countable";

/**
 * Outside hosts and apps kept in one day. A visitor writes the Referer header, so without a cap one
 * script could add a row per request. With it a day is about 6 paths x (200 hosts + 4 markers) rows,
 * plus 6 for each host of the overshoot below.
 */
const MAX_HOSTS_A_DAY = 200;

/**
 * One statement, so loads at the same moment each count: Postgres locks the row they share. The cap
 * is read without a lock, so statements running together can each add a last host. The overshoot is
 * at most the number of connections writing at once, less one, and it doesn't grow afterwards.
 */
export async function addPageLoad(sql: Sql, load: PageLoad, day: string): Promise<void> {
  const { path, referrer } = load;
  const outside = !Object.values<string>(REFERRER).includes(referrer);
  const kept = outside
    ? sql`case
        when exists (select from page_loads where day = ${day}::date and referrer = ${referrer}::text)
          or (select count(distinct referrer) from page_loads where day = ${day}::date and referrer not like '(%') < ${MAX_HOSTS_A_DAY}::int
        then ${referrer}::text else ${REFERRER.other}::text end`
    : sql`${referrer}::text`;
  await sql`
    insert into page_loads (day, path, referrer, loads)
    select ${day}::date, ${path}::text, ${kept}, 1
    on conflict (day, path, referrer) do update set loads = page_loads.loads + 1`;
}

export interface DayCount {
  day: string;
  /** A path or a referrer. */
  name: string;
  loads: number;
}

export interface PageLoadCounts {
  byPath: DayCount[];
  byReferrer: DayCount[];
}

/** The `days` days up to `today` (UTC, included), newest first, then most loads first. */
export async function readPageLoads(sql: Sql, today: string, days: number): Promise<PageLoadCounts> {
  const by = async (column: "path" | "referrer") => [
    ...(await sql<DayCount[]>`
      select day::text as day, ${sql(column)} as name, sum(loads)::float as loads
      from page_loads where day > ${today}::date - ${days}::int and day <= ${today}::date
      group by page_loads.day, ${sql(column)} order by page_loads.day desc, sum(loads) desc, ${sql(column)}`),
  ];
  return { byPath: await by("path"), byReferrer: await by("referrer") };
}
