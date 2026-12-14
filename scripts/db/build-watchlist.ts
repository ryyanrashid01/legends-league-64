/**
 * Derive the curated event watchlist from the history already ingested.
 *
 *   bun run watchlist:build
 *   bun run watchlist:build --min-games 20 --since 2022-01-01
 *
 * The question the crawler needs answered is "which tournaments do 2700
 * players actually turn up to", and six years of games answer it better than
 * any hand-written list. Engine events fall out on their own: the filter is on
 * players carrying a FIDE id, and TCEC's competitors do not have one.
 */
import { sql } from "drizzle-orm";
import { connect } from "@/db/connect";

const argv = process.argv.slice(2);
let minGames = 20;
let since = "2022-01-01";
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === "--min-games") minGames = Number(argv[(i += 1)]);
  else if (argv[i] === "--since") since = argv[(i += 1)];
}

const { db, pool } = connect();

await db.execute(sql`
  insert into watched_events (pattern, elite_games, last_seen, source, active)
  with elite as (
    select
      trim(
        regexp_replace(
          regexp_replace(lower(g.event), '\\s*(19|20)[0-9]{2}([/-][0-9]{2})?\\s*', ' ', 'g'),
          '\\s*\\|.*$', ''
        )
      ) as pattern,
      count(*)::int as games,
      max(g.played_on) as last_seen
    from games g
    join players p
      on p.id in (g.white_player_id, g.black_player_id)
    where g.event is not null
      and g.played_on >= ${since}::date
      and g.variant is null
      -- A FIDE id is what makes a competitor human: engines have none, so
      -- TCEC and the rest drop out without needing a name blocklist.
      and p.fide_id is not null
      and (
        (g.white_player_id = p.id and g.white_elo >= 2700) or
        (g.black_player_id = p.id and g.black_elo >= 2700)
      )
    group by 1
  )
  select pattern, games, last_seen, 'derived', true
  from elite
  where games >= ${minGames} and length(pattern) >= 4
  on conflict (pattern) do update
    set elite_games = excluded.elite_games,
        last_seen = excluded.last_seen
`);

const { rows } = (await db.execute(sql`
  select count(*)::int as n,
         sum(elite_games)::int as games
  from watched_events where active
`)) as { rows: { n: number; games: number }[] };

const { rows: top } = (await db.execute(sql`
  select pattern, elite_games from watched_events
  where active order by elite_games desc limit 12
`)) as { rows: { pattern: string; elite_games: number }[] };

console.log(
  `${rows[0].n} watched events covering ${rows[0].games.toLocaleString()} elite games\n`,
);
for (const row of top) {
  console.log(`  ${String(row.elite_games).padStart(5)}  ${row.pattern}`);
}

await pool.end();
