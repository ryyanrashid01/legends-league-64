/**
 * Proof-of-concept: the 2025 classical Legends League, computed from the games
 * alone.
 *
 * The production path in compute-league.ts takes membership from the monthly
 * FIDE lists, but only the current month can be downloaded, so every member
 * currently looks as though they joined on 1 December 2026 and nothing scores.
 *
 * The fix this demonstrates: a PGN's Elo tags are the players' *contemporaneous*
 * ratings, so a player can be admitted the first time they appear in a game
 * rated 2700 or above, and measured against that same tag thereafter. No FIDE
 * list archive required, and it works backwards through the whole corpus.
 */
import { sql } from "drizzle-orm";
import { connect } from "@/db/connect";
import { foldStanding, type LegendsGameInput } from "@/lib/ratings/legends";
import { performanceRating } from "@/lib/ratings/performance";

const YEAR = Number(process.argv[2] ?? 2025);
const THRESHOLD = 2700;
const K = 10;

const { db, pool } = connect();

const { rows } = (await db.execute(sql`
  select
    p.id as player_id, p.name, g.played_on,
    case when g.white_player_id = p.id then g.white_elo else g.black_elo end as own_elo,
    case when g.white_player_id = p.id then g.black_elo else g.white_elo end as opp_elo,
    case
      when g.white_player_id = p.id then
        case g.result when '1-0' then 1.0 when '0-1' then 0.0 else 0.5 end
      else
        case g.result when '0-1' then 1.0 when '1-0' then 0.0 else 0.5 end
    end as score
  from games g
  join players p on p.id in (g.white_player_id, g.black_player_id)
  where g.format = 'classical'
    and g.played_on >= ${`${YEAR}-01-01`}::date
    and g.played_on <= ${`${YEAR}-12-31`}::date
    and g.white_elo is not null and g.black_elo is not null
  order by g.played_on, g.id
`)) as { rows: Record<string, unknown>[] };

interface Row {
  name: string;
  playedOn: string;
  ownElo: number;
  oppElo: number;
  score: number;
}

const byPlayer = new Map<number, Row[]>();
for (const r of rows) {
  const id = Number(r.player_id);
  if (!byPlayer.has(id)) byPlayer.set(id, []);
  byPlayer.get(id)!.push({
    name: String(r.name),
    playedOn: String(r.played_on),
    ownElo: Number(r.own_elo),
    oppElo: Number(r.opp_elo),
    score: Number(r.score),
  });
}

const table: {
  name: string;
  points: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  perf: number;
  perfLower: number;
  joined: string;
}[] = [];

for (const games of byPlayer.values()) {
  // Admitted the first time they appear rated at or above the threshold.
  const entryIndex = games.findIndex((g) => g.ownElo >= THRESHOLD);
  if (entryIndex === -1) continue;

  const scoring = games.slice(entryIndex);
  const inputs: LegendsGameInput[] = scoring.map((g) => ({
    memberRating: g.ownElo,
    opponentRating: g.oppElo,
    score: g.score,
    k: K,
  }));

  const standing = foldStanding(inputs, 2700);
  const perf = performanceRating(
    scoring.map((g) => ({ opponentRating: g.oppElo, score: g.score })),
    { priorRating: scoring[0].ownElo },
  );

  table.push({
    name: games[0].name,
    points: standing.points,
    games: standing.games,
    wins: standing.wins,
    draws: standing.draws,
    losses: standing.losses,
    perf: perf.rating,
    perfLower: perf.ratingLower,
    joined: scoring[0].playedOn,
  });
}

table.sort((a, b) => b.points - a.points);

console.log(`\n  ${YEAR} LEGENDS LEAGUE — classical (proof of concept)\n`);
console.log(
  "  #   Player                        Points    GP   W-D-L      Perf   Since",
);
console.log("  " + "-".repeat(76));
for (const [i, row] of table.slice(0, 20).entries()) {
  console.log(
    `  ${String(i + 1).padStart(2)}  ${row.name.slice(0, 26).padEnd(28)}` +
      `${row.points.toFixed(1).padStart(7)}  ${String(row.games).padStart(4)}   ` +
      `${`${row.wins}-${row.draws}-${row.losses}`.padEnd(9)} ` +
      `${row.perf.toFixed(0).padStart(5)}   ${row.joined}`,
  );
}

const qualified = table.filter((r) => r.games >= 20);
qualified.sort((a, b) => b.perfLower - a.perfLower);
console.log(
  `\n  PERFORMANCE TABLE — ranked on the lower bound, ${qualified.length} of ${table.length} qualified (20+ games)\n`,
);
console.log("  #   Player                          Perf   Lower    GP");
console.log("  " + "-".repeat(60));
for (const [i, row] of qualified.slice(0, 10).entries()) {
  console.log(
    `  ${String(i + 1).padStart(2)}  ${row.name.slice(0, 26).padEnd(28)}` +
      `${row.perf.toFixed(0).padStart(6)}  ${row.perfLower.toFixed(0).padStart(6)}  ${String(row.games).padStart(4)}`,
  );
}

await pool.end();
