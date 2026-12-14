/**
 * Create the season rows the league is computed against.
 *
 *   bun run seed:seasons              # current year
 *   bun run seed:seasons --year 2026
 *
 * Each (year, format) pair carries its own parameters because the three rating
 * pools are not comparable:
 *
 *  - kFactor follows FIDE: 10 for established classical players above 2400, a
 *    flat 20 in rapid and blitz. Note that K only scales the points axis — it
 *    cannot reorder the table — so this is a readability choice.
 *  - performanceMinGames differs because players get through far more games in
 *    a season of blitz than of classical. It gates the *performance* table
 *    only. The league needs no such gate: it is a counting stat, so a short
 *    sample yields a small total and cannot reach the top on a lucky run.
 *  - entryThreshold is 2700 everywhere for now, but the blitz pool sits higher
 *    than the classical one, so blitz will likely need raising once there is a
 *    season of data to look at.
 */
import { sql } from "drizzle-orm";
import { connect } from "@/db/connect";
import { seasons } from "@/db/schema";

const PARAMETERS = [
  { format: "classical" as const, entryThreshold: 2700, kFactor: 10, performanceMinGames: 20 },
  { format: "rapid" as const, entryThreshold: 2700, kFactor: 20, performanceMinGames: 30 },
  { format: "blitz" as const, entryThreshold: 2700, kFactor: 20, performanceMinGames: 40 },
];

async function main() {
  const argv = process.argv.slice(2);
  let year = new Date().getUTCFullYear();
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--year") year = Number.parseInt(argv[(i += 1)], 10);
  }

  const { db, pool } = connect();
  const currentYear = new Date().getUTCFullYear();

  await db
    .insert(seasons)
    .values(
      PARAMETERS.map((p) => ({
        year,
        format: p.format,
        startsOn: `${year}-01-01`,
        endsOn: `${year}-12-31`,
        entryThreshold: p.entryThreshold,
        startingPoints: 2700,
        kFactor: p.kFactor,
        performanceMinGames: p.performanceMinGames,
        isCurrent: year === currentYear,
      })),
    )
    .onConflictDoUpdate({
      target: [seasons.year, seasons.format],
      set: {
        entryThreshold: sql`excluded.entry_threshold`,
        kFactor: sql`excluded.k_factor`,
        performanceMinGames: sql`excluded.performance_min_games`,
        isCurrent: sql`excluded.is_current`,
      },
    });

  console.log(`seeded ${PARAMETERS.length} seasons for ${year}`);
  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
