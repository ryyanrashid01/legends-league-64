/**
 * Mark Armageddon games from their own clocks.
 *
 *   bun run mark:armageddon
 *
 * Only games with movetext can be judged, which in practice means those from
 * the broadcast API — the historical Parquet backfill leaves movetext out to
 * keep the download small. See isArmageddon for why the clocks are the only
 * trustworthy signal.
 */
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { connect } from "@/db/connect";
import { games } from "@/db/schema";
import { isArmageddon } from "@/lib/ingest/parse";

const { db, pool } = connect();

const candidates = await db
  .select({ id: games.id, pgn: games.pgn })
  .from(games)
  .where(and(isNotNull(games.pgn), isNull(games.variant)));

const hits = candidates.filter((g) => isArmageddon(g.pgn)).map((g) => g.id);

console.log(
  `${candidates.length.toLocaleString()} games with movetext, ${hits.length} Armageddon`,
);

const CHUNK = 500;
for (let i = 0; i < hits.length; i += CHUNK) {
  const slice = hits.slice(i, i + CHUNK);
  await db.execute(sql`
    update games set variant = 'armageddon'
    where id in (${sql.join(
      slice.map((id) => sql`${id}`),
      sql`, `,
    )})
  `);
}

const { rows } = (await db.execute(sql`
  select coalesce(variant, 'standard') as variant, count(*)::int as n
  from games where pgn is not null group by 1 order by 2 desc
`)) as { rows: { variant: string; n: number }[] };
for (const row of rows) console.log(`  ${row.variant.padEnd(12)} ${row.n}`);

await pool.end();
