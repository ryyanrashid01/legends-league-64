/**
 * Rebuild the Legends League standings for a season, from the FIDE monthly
 * rating lists.
 *
 *   bun run compute:league                            # current year
 *   bun run compute:league --year 2026 --format classical
 *
 * The league is computed from rating changes, not from games.
 *
 * A player's FIDE rating change across a period is, by definition,
 * K x sum(score - expected) measured against their real rating — which is
 * precisely what this league scores. So the twelve monthly lists describe a
 * season exactly, while crawling the games that produced it never can: elite
 * players play rated events nobody broadcasts, and a counting stat built from
 * a partial sample is not a smaller version of the truth, it is a different
 * number. Measured against FIDE, a games-derived table had Abdusattorov at
 * -18 where FIDE had him level, and Firouzja at +14 where FIDE had him -3 —
 * wrong signs, not just short totals.
 *
 * That would leave the table a month stale, so the live tail is added back
 * on top: the settled part of the season comes from the lists, and the games
 * played since the last published list are scored from broadcasts and added.
 * Only the tail depends on game coverage, it spans days rather than a year,
 * and it covers current broadcasts where coverage is strongest. The two parts
 * are stored separately so the site can show which is provisional.
 *
 * Games are still ingested, and they still matter: the per-game ledger, the
 * form guide and the performance ratings all come from them. Those are rate
 * statistics and degrade gracefully — fewer games widens an interval and says
 * so. The league is the one place partial coverage could lie silently, so it
 * no longer depends on it.
 *
 * Three steps, each idempotent:
 *
 *  1. Membership. Rolling admission — a player joins in the first rating
 *     period of the season in which they reach the threshold, and games before
 *     that do not score. Once in, a member stays in for the rest of the season
 *     even after dropping back below the line; they are marked `dormant`.
 *
 *  2. Standings. Points are the sum of the member's rating changes from the
 *     period they joined to the end of the season, and games played is FIDE's
 *     own count over the same periods.
 *
 *  3. Ledger. Still built from games, for the player pages, and still the
 *     source of the form guide and the win/draw/loss record. It is explicitly
 *     a partial view and is no longer what the table totals.
 */
import { sql } from "drizzle-orm";
import { connect } from "@/db/connect";

type Format = "classical" | "rapid" | "blitz";

async function computeSeason(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  year: number,
  format: Format,
) {
  const [season] = await db
    .execute(
      sql`
        select year, format, starts_on, ends_on, entry_threshold,
               starting_points, title_min_games
        from seasons
        where year = ${year} and format = ${format}::format
      `,
    )
    .then((r: { rows: Record<string, unknown>[] }) => r.rows);

  if (!season) {
    console.log(`${year} ${format}: no season row — run seed:seasons first`);
    return;
  }

  const threshold = Number(season.entry_threshold);
  const startingPoints = Number(season.starting_points);
  const titleMinGames = Number(season.title_min_games);
  const startsOn = String(season.starts_on);
  const endsOn = String(season.ends_on);

  const [periods] = await db
    .execute(
      sql`
        select count(*)::int as n
        from (select distinct period from player_ratings
              where format = ${format}::format
                and period between ${startsOn}::date and ${endsOn}::date) p
      `,
    )
    .then((r: { rows: Record<string, unknown>[] }) => r.rows);

  if (Number(periods.n) < 2) {
    console.log(
      `${year} ${format}: only ${periods.n} rating period(s) loaded — ` +
        `run ingest:fide-season ${year} first`,
    );
    return;
  }

  // --- 1. Membership -------------------------------------------------------
  await db.execute(sql`
    delete from league_memberships
    where season_year = ${year} and format = ${format}::format
  `);

  await db.execute(sql`
    insert into league_memberships
      (season_year, format, player_id, joined_on, entry_rating, status, dropped_on, peak_rating)
    with in_season as (
      select player_id, period, rating,
             row_number() over (partition by player_id order by period desc) as recency
      from player_ratings
      where format = ${format}::format
        and period between ${startsOn}::date and ${endsOn}::date
    ),
    crossed as (
      select player_id, min(period) as joined_period, max(rating) as peak
      from in_season
      where rating >= ${threshold}
      group by player_id
    )
    select
      ${year},
      ${format}::format,
      c.player_id,
      c.joined_period,
      entry.rating,
      case when latest.rating >= ${threshold} then 'active' else 'dormant' end::membership_status,
      case when latest.rating >= ${threshold} then null else latest.period end,
      c.peak
    from crossed c
    join in_season entry
      on entry.player_id = c.player_id and entry.period = c.joined_period
    join in_season latest
      on latest.player_id = c.player_id and latest.recency = 1
  `);

  // --- 2. Standings --------------------------------------------------------
  // Points are the member's rating change from the period they joined to the
  // end of the season; games played is FIDE's own count over the same span.
  await db.execute(sql`
    delete from league_standings
    where season_year = ${year} and format = ${format}::format
  `);

  await db.execute(sql`
    insert into league_standings
      (season_year, format, player_id, points, points_per_game, games,
       wins, draws, losses, rank, previous_rank, title_eligible,
       live_points, live_games, recent_change, recent_games, computed_at)
    with member_periods as (
      select m.player_id, r.period, r.rating, r.games
      from league_memberships m
      join player_ratings r
        on r.player_id = m.player_id
       and r.format = ${format}::format
       and r.period >= m.joined_on
       and r.period <= ${endsOn}::date
      where m.season_year = ${year} and m.format = ${format}::format
    ),
    bounds as (
      select player_id,
             min(period) as first_period,
             max(period) as last_period,
             -- FIDE's games count for a period covers the month before it, so
             -- the joining period's own games predate membership.
             sum(games) filter (where period > (select min(period) from member_periods mp2
                                                where mp2.player_id = member_periods.player_id))::int as games
      from member_periods
      group by player_id
    ),
    totals as (
      select
        b.player_id,
        (last_r.rating - first_r.rating)::float8 as net,
        coalesce(b.games, 0) as games
      from bounds b
      join member_periods first_r
        on first_r.player_id = b.player_id and first_r.period = b.first_period
      join member_periods last_r
        on last_r.player_id = b.player_id and last_r.period = b.last_period
      -- A player who played no rated game did not have a season. Retired
      -- names sit above the threshold on frozen ratings indefinitely, and
      -- listing them mid-table at exactly zero says nothing about the year.
      where coalesce(b.games, 0) > 0
    ),
    observed as (
      -- Forfeits are excluded: nobody won or lost a game nobody played.
      select l.player_id,
             count(*) filter (where l.score = 1.0)::int as wins,
             count(*) filter (where l.score = 0.5)::int as draws,
             count(*) filter (where l.score = 0.0)::int as losses
      from league_ledger l
      join games g on g.id = l.game_id and not g.unplayed
      where l.season_year = ${year} and l.format = ${format}::format
      group by l.player_id
    ),
    -- The most recent published period, for momentum. Complete by
    -- construction, unlike anything derived from the games we hold.
    recent as (
      select mp.player_id,
             (mp.rating - prev.rating)::float8 as change,
             mp.games::int as games
      from member_periods mp
      join lateral (
        select rating from player_ratings r
        where r.player_id = mp.player_id
          and r.format = ${format}::format
          and r.period < mp.period
        order by r.period desc limit 1
      ) prev on true
      where mp.period = (
        select max(period) from member_periods m2 where m2.player_id = mp.player_id
      )
    ),
    -- Games played after the newest published list: the live tail.
    live as (
      select player_id,
             sum(points)::float8 as points,
             count(*)::int as games
      from league_ledger
      where season_year = ${year} and format = ${format}::format
        and played_on >= (
          select max(period) from player_ratings where format = ${format}::format
        )
      group by player_id
    )
    select
      ${year}, ${format}::format, t.player_id,
      ${startingPoints} + t.net + coalesce(l.points, 0),
      case
        when (t.games + coalesce(l.games, 0)) > 0
        then (t.net + coalesce(l.points, 0)) / (t.games + coalesce(l.games, 0))
        else 0
      end,
      t.games + coalesce(l.games, 0),
      coalesce(o.wins, 0), coalesce(o.draws, 0), coalesce(o.losses, 0),
      rank() over (order by t.net + coalesce(l.points, 0) desc),
      null,
      (t.games + coalesce(l.games, 0)) >= ${titleMinGames},
      coalesce(l.points, 0),
      coalesce(l.games, 0),
      coalesce(rc.change, 0),
      coalesce(rc.games, 0),
      now()
    from totals t
    left join observed o on o.player_id = t.player_id
    left join live l on l.player_id = t.player_id
    left join recent rc on rc.player_id = t.player_id
  `);

  const [counts] = await db
    .execute(
      sql`
        select
          (select count(*) from league_memberships
            where season_year = ${year} and format = ${format}::format) as members,
          (select count(*) from league_memberships
            where season_year = ${year} and format = ${format}::format
              and status = 'dormant') as dormant,
          (select count(*) from league_standings
            where season_year = ${year} and format = ${format}::format
              and title_eligible) as in_race,
          (select coalesce(sum(games), 0) from league_standings
            where season_year = ${year} and format = ${format}::format) as games
      `,
    )
    .then((r: { rows: Record<string, unknown>[] }) => r.rows);

  console.log(
    `${year} ${format}: ${counts.members} members (${counts.dormant} dormant), ` +
      `${counts.games} FIDE-rated games, ${counts.in_race} in the title race`,
  );
}

async function main() {
  const argv = process.argv.slice(2);
  let year = new Date().getUTCFullYear();
  let only: Format | null = null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--year") year = Number.parseInt(argv[(i += 1)], 10);
    else if (argv[i] === "--format") only = argv[(i += 1)] as Format;
  }

  const formats: Format[] = only ? [only] : ["classical", "rapid", "blitz"];
  const { db, pool } = connect();
  for (const format of formats) await computeSeason(db, year, format);
  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
