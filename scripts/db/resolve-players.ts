/**
 * Link games to players on FIDE id.
 *
 *   bun run resolve:players
 *
 * Ingest stores each game's raw `white_fide_id`/`black_fide_id` and creates the
 * player rows, but deliberately does not resolve the foreign keys inline: a game
 * can arrive before the player row it refers to, and resolving row by row during
 * a 931,000-game load would be the slowest part of it by far.
 *
 * So resolution is a separate set-based pass, run after any ingest. It is
 * idempotent and only touches rows that are still unresolved.
 */
import { sql } from "drizzle-orm";
import { connect } from "@/db/connect";

const { db, pool } = connect();

for (const colour of ["white", "black"] as const) {
  const result = await db.execute(sql`
    update games g
    set ${sql.raw(`${colour}_player_id`)} = p.id
    from players p
    where p.fide_id = g.${sql.raw(`${colour}_fide_id`)}
      and g.${sql.raw(`${colour}_player_id`)} is null
      and g.${sql.raw(`${colour}_fide_id`)} is not null
  `);
  console.log(`${colour}: linked ${result.rowCount ?? 0} games`);
}

const { rows } = (await db.execute(sql`
  select
    count(*) as total,
    count(*) filter (where white_player_id is not null and black_player_id is not null) as both_resolved,
    count(*) filter (where white_player_id is null and black_player_id is null) as neither
  from games
`)) as { rows: Record<string, unknown>[] };

console.log(
  `games: ${rows[0].total} total, ${rows[0].both_resolved} fully resolved, ${rows[0].neither} with neither side resolved`,
);

await pool.end();
