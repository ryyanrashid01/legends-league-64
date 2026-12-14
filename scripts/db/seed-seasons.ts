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
 *  - titleMinGames marks who is in the running for the season title. It is
 *    not a gate: every member stays in the table with every point they earned,
 *    the way a batting title has a qualification while the stats page still
 *    lists everyone. It exists because the counting stat protects the top of
 *    the table but not the middle — a player on three games can finish above
 *    one on thirty when both are a point or two above expectation.
 *  - performanceMinGames gates the *performance* table only, and is set low on
 *    purpose. The credible interval already does the statistical work — a
 *    short sample gets a wide bar and sorts down the table on its own — so the
 *    gate is only there to give readers a clean answer to "who is ranked".
 *    Set too high it does harm rather than good: at 30 games, the 2025 rapid
 *    table ranked 4 players of 23 and left Carlsen, at a 2865 performance,
 *    unranked. These numbers sit near half the median games per member, which
 *    keeps most of the field ranked while still excluding a two-game cameo.
 *    The league itself needs no such gate: it is a counting stat, so a short
 *    sample yields a small total and cannot reach the top on a lucky run.
 *  - entryThreshold is 2700 everywhere for now, but the blitz pool sits higher
 *    than the classical one, so blitz will likely need raising once there is a
 *    season of data to look at.
 */
import { sql } from "drizzle-orm";
import { connect } from "@/db/connect";
import { seasons } from "@/db/schema";

const PARAMETERS = [
  { format: "classical" as const, entryThreshold: 2700, kFactor: 10, performanceMinGames: 15, titleMinGames: 15 },
  { format: "rapid" as const, entryThreshold: 2700, kFactor: 20, performanceMinGames: 8, titleMinGames: 10 },
  { format: "blitz" as const, entryThreshold: 2700, kFactor: 20, performanceMinGames: 15, titleMinGames: 15 },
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
        titleMinGames: p.titleMinGames,
        isCurrent: year === currentYear,
      })),
    )
    .onConflictDoUpdate({
      target: [seasons.year, seasons.format],
      set: {
        entryThreshold: sql`excluded.entry_threshold`,
        kFactor: sql`excluded.k_factor`,
        performanceMinGames: sql`excluded.performance_min_games`,
        titleMinGames: sql`excluded.title_min_games`,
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
