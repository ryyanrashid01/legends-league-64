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
import { and, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { connect } from "@/db/connect";
import { games } from "@/db/schema";
import { isArmageddon } from "@/lib/ingest/parse";

const { db, pool } = connect();

// Re-evaluated from scratch every run, including games already marked, so a
// correction to the detector unmarks its own false positives.
const candidates = await db
  .select({ id: games.id, pgn: games.pgn, variant: games.variant })
  .from(games)
  .where(
    and(
      isNotNull(games.pgn),
      or(isNull(games.variant), eq(games.variant, "armageddon")),
    ),
  );

const hits = candidates.filter((g) => isArmageddon(g.pgn)).map((g) => g.id);
const unmark = candidates
  .filter((g) => g.variant === "armageddon" && !isArmageddon(g.pgn))
  .map((g) => g.id);

if (unmark.length > 0) {
  const CLEAR = 500;
  for (let i = 0; i < unmark.length; i += CLEAR) {
    const slice = unmark.slice(i, i + CLEAR);
    await db.execute(sql`
      update games set variant = null
      where id in (${sql.join(
        slice.map((id) => sql`${id}`),
        sql`, `,
      )})
    `);
  }
  console.log(`${unmark.length} games unmarked by the corrected detector`);
}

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
