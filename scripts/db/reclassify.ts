/**
 * Re-derive every game's format from its stored time control.
 *
 *   bun run reclassify
 *
 * The raw `time_control` is kept on every row precisely so that a correction
 * to the parser can be applied to the whole corpus without re-ingesting it.
 * Run this after any change to classifyFormat, then recompute the seasons.
 */
import { sql } from "drizzle-orm";
import { connect } from "@/db/connect";
import { classifyFormat } from "@/lib/ingest/parse";

const { db, pool } = connect();

const { rows } = (await db.execute(sql`
  select distinct time_control from games where time_control is not null
`)) as { rows: { time_control: string }[] };

console.log(`${rows.length.toLocaleString()} distinct time controls`);

const buckets = new Map<string, string[]>();
let unreadable = 0;

for (const row of rows) {
  const format = classifyFormat(row.time_control);
  if (!format) {
    unreadable += 1;
    continue;
  }
  if (!buckets.has(format)) buckets.set(format, []);
  buckets.get(format)!.push(row.time_control);
}

let changed = 0;
for (const [format, controls] of buckets) {
  // Chunked so the IN list never grows past what Postgres will plan happily.
  const CHUNK = 500;
  for (let i = 0; i < controls.length; i += CHUNK) {
    const slice = controls.slice(i, i + CHUNK);
    const result = await db.execute(sql`
      update games
      set format = ${format}::format, format_source = 'time_control'
      where time_control in (${sql.join(
        slice.map((c) => sql`${c}`),
        sql`, `,
      )})
        and (format is distinct from ${format}::format
             or format_source is distinct from 'time_control')
    `);
    changed += result.rowCount ?? 0;
  }
  console.log(`${format}: ${controls.length} controls`);
}

// Anything the time control could not settle has its format cleared. An
// event-name guess used to fill these in, and it is exactly what put Norway
// Chess Armageddon games in the classical league. A game with no structural
// evidence is better left unscored than scored wrongly.
const cleared = await db.execute(sql`
  update games set format = null, format_source = null
  where format_source is distinct from 'fide_tc'
    and format_source is distinct from 'time_control'

`);
console.log(`\n${cleared.rowCount ?? 0} games cleared for lack of evidence`);

const { rows: after } = (await db.execute(sql`
  select coalesce(format::text, 'unclassified') as format, count(*)::int as n
  from games group by 1 order by 2 desc
`)) as { rows: { format: string; n: number }[] };

console.log(`\n${changed.toLocaleString()} games reclassified`);
console.log(`${unreadable} controls still unreadable`);
for (const row of after) {
  console.log(`  ${row.format.padEnd(14)} ${row.n.toLocaleString()}`);
}

await pool.end();
