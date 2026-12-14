/**
 * Compute performance ratings for every league member, for the full season and
 * for each month within it.
 *
 *   bun run compute:performance --year 2025
 *
 * Fitted by maximum likelihood with a shrinkage prior and ranked on the lower
 * bound of the credible interval — see docs/RATINGS.md for why, and
 * src/lib/ratings/performance.ts for the implementation.
 *
 * The minimum-games gate decides who gets a *rank*, not who gets computed.
 * Unqualified players are still stored and still shown, de-emphasised, in the
 * same visual register as a dormant member.
 */
import { sql } from "drizzle-orm";
import { connect } from "@/db/connect";
import { performanceRating } from "@/lib/ratings/performance";

type Format = "classical" | "rapid" | "blitz";

const argv = process.argv.slice(2);
let year = new Date().getUTCFullYear();
let only: Format | null = null;
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === "--year") year = Number.parseInt(argv[(i += 1)], 10);
  else if (argv[i] === "--format") only = argv[(i += 1)] as Format;
}

const { db, pool } = connect();
const formats: Format[] = only ? [only] : ["classical", "rapid", "blitz"];

for (const format of formats) {
  const [season] = (
    (await db.execute(sql`
      select performance_min_games from seasons
      where year = ${year} and format = ${format}::format
    `)) as { rows: Record<string, unknown>[] }
  ).rows;
  if (!season) continue;
  const minGames = Number(season.performance_min_games);

  const { rows } = (await db.execute(sql`
    select l.player_id, m.entry_rating, l.played_on, l.opponent_rating, l.score
    from league_ledger l
    join league_memberships m
      on m.season_year = l.season_year and m.format = l.format
     and m.player_id = l.player_id
    where l.season_year = ${year} and l.format = ${format}::format
    order by l.player_id, l.played_on
  `)) as { rows: Record<string, unknown>[] };

  interface Game {
    opponentRating: number;
    score: number;
    month: string;
  }
  const byPlayer = new Map<number, { prior: number; games: Game[] }>();

  for (const r of rows) {
    const id = Number(r.player_id);
    if (!byPlayer.has(id)) {
      byPlayer.set(id, { prior: Number(r.entry_rating), games: [] });
    }
    byPlayer.get(id)!.games.push({
      opponentRating: Number(r.opponent_rating),
      score: Number(r.score),
      month: String(r.played_on).slice(0, 7),
    });
  }

  // One row per (player, window). Windows: the whole year, and each month.
  const computed: {
    playerId: number;
    window: string;
    windowStart: string;
    windowEnd: string;
    games: Game[];
    prior: number;
  }[] = [];

  for (const [playerId, { prior, games }] of byPlayer) {
    computed.push({
      playerId,
      window: String(year),
      windowStart: `${year}-01-01`,
      windowEnd: `${year}-12-31`,
      games,
      prior,
    });

    const months = new Map<string, Game[]>();
    for (const g of games) {
      if (!months.has(g.month)) months.set(g.month, []);
      months.get(g.month)!.push(g);
    }
    for (const [month, monthGames] of months) {
      const last = new Date(
        Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
      );
      computed.push({
        playerId,
        window: month,
        windowStart: `${month}-01`,
        windowEnd: last.toISOString().slice(0, 10),
        games: monthGames,
        prior,
      });
    }
  }

  const results = computed.map((c) => {
    const fit = performanceRating(c.games, { priorRating: c.prior });
    return {
      ...c,
      fit,
      // A month is far shorter than a season, so the season's gate would
      // disqualify everyone. Months use a proportionate floor.
      qualified:
        c.window.length === 4
          ? c.games.length >= minGames
          : c.games.length >= Math.max(5, Math.round(minGames / 4)),
    };
  });

  await db.execute(sql`
    delete from performance_ratings
    where format = ${format}::format
      and ("window" = ${String(year)} or "window" like ${`${year}-%`})
  `);

  const CHUNK = 500;
  for (let i = 0; i < results.length; i += CHUNK) {
    const chunk = results.slice(i, i + CHUNK);
    await db.execute(sql`
      insert into performance_ratings
        (player_id, format, "window", window_start, window_end, games, score,
         opponent_average, rating_raw, rating, standard_error,
         rating_lower, rating_upper, qualified)
      values ${sql.join(
        chunk.map(
          (r) => sql`(
            ${r.playerId}, ${format}::format, ${r.window},
            ${r.windowStart}::date, ${r.windowEnd}::date,
            ${r.fit.games}, ${r.fit.score}, ${r.fit.opponentAverage},
            ${Number.isFinite(r.fit.ratingRaw) ? r.fit.ratingRaw : null},
            ${r.fit.rating}, ${r.fit.standardError},
            ${r.fit.ratingLower}, ${r.fit.ratingUpper}, ${r.qualified}
          )`,
        ),
        sql`, `,
      )}
    `);
  }

  // Rank within each window, qualified players only.
  await db.execute(sql`
    with ranked as (
      select id, rank() over (
        partition by "window" order by rating_lower desc
      ) as position
      from performance_ratings
      where format = ${format}::format
        and qualified
        and ("window" = ${String(year)} or "window" like ${`${year}-%`})
    )
    update performance_ratings p
    set rank = ranked.position
    from ranked
    where ranked.id = p.id
  `);

  const qualified = results.filter((r) => r.qualified && r.window.length === 4);
  console.log(
    `${year} ${format}: ${results.length} windows computed, ` +
      `${qualified.length} of ${byPlayer.size} qualified for the season table`,
  );
}

await pool.end();
