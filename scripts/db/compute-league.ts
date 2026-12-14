/**
 * Rebuild the Legends League ledger and standings for a season.
 *
 *   bun run compute:league                            # current year, all formats
 *   bun run compute:league --year 2026 --format classical
 *
 * Three steps, each idempotent:
 *
 *  1. Membership. Rolling admission — a player joins on the first day of the
 *     rating period in which they first reach the season's threshold, and that
 *     date is kept. Games before it do not score. Once in, a member stays in for
 *     the rest of the season even after dropping back below the line; they are
 *     marked `dormant` instead, keeping every point earned but rendered
 *     de-emphasised so they do not compete for attention with the players still
 *     above it.
 *
 *  2. Ledger. One row per scoring game, holding the expectation the member was
 *     measured against, so every figure on the site is auditable to one game.
 *
 *  3. Standings. Totals, rates and ranks, with the previous rank preserved for
 *     movement arrows.
 *
 * On which rating sets the bar: the member's own *real* rating, never their
 * league score. That is what makes the 2700 reset mean something — it gives
 * every member the same bar of zero, so the table answers "who most exceeded
 * what they were supposed to do" rather than re-deriving who is strongest.
 *
 * And on where that rating comes from: a PGN's `WhiteElo`/`BlackElo` tags are
 * the players' ratings *at the time the game was played*, which is exactly what
 * the expectation needs. The monthly FIDE list is the fallback, because we can
 * only download the current one — historical months would have to be archived
 * going forward.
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
  const [season] = await db.execute(sql`
    select year, format, starts_on, ends_on, entry_threshold,
           starting_points, k_factor
    from seasons
    where year = ${year} and format = ${format}::format
  `).then((r: { rows: Record<string, unknown>[] }) => r.rows);

  if (!season) {
    console.log(`${year} ${format}: no season row — run seed:seasons first`);
    return;
  }

  const threshold = Number(season.entry_threshold);
  const k = Number(season.k_factor);
  const startingPoints = Number(season.starting_points);
  const startsOn = String(season.starts_on);
  const endsOn = String(season.ends_on);

  // --- 1. Membership -------------------------------------------------------
  // Joined on the first day of the earliest period in which they reached the
  // threshold. Dormant when their most recent period in the season is below it.
  await db.execute(sql`
    insert into league_memberships
      (season_year, format, player_id, joined_on, entry_rating, status, dropped_on, peak_rating)
    with in_season as (
      select player_id, period, rating,
             row_number() over (partition by player_id order by period) as asc_rank,
             row_number() over (partition by player_id order by period desc) as desc_rank
      from player_ratings
      where format = ${format}::format
        and period between ${startsOn}::date and ${endsOn}::date
    ),
    crossed as (
      select player_id, min(period) as joined_period
      from in_season
      where rating >= ${threshold}
      group by player_id
    )
    select
      ${year},
      ${format}::format,
      c.player_id,
      date_trunc('month', c.joined_period)::date,
      entry.rating,
      case when latest.rating >= ${threshold} then 'active' else 'dormant' end::membership_status,
      case when latest.rating >= ${threshold} then null else latest.period end,
      peak.peak
    from crossed c
    join in_season entry
      on entry.player_id = c.player_id and entry.period = c.joined_period
    join lateral (
      select rating, period from in_season i
      where i.player_id = c.player_id and i.desc_rank = 1
    ) latest on true
    join lateral (
      select max(rating) as peak from in_season i where i.player_id = c.player_id
    ) peak on true
    on conflict (season_year, format, player_id) do update
      set joined_on = excluded.joined_on,
          entry_rating = excluded.entry_rating,
          status = excluded.status,
          dropped_on = excluded.dropped_on,
          peak_rating = excluded.peak_rating
  `);

  // --- 2. Ledger -----------------------------------------------------------
  // Rebuilt wholesale: cheap at this scale, and it keeps the ledger honest
  // when a late rating correction changes an expectation retrospectively.
  await db.execute(sql`
    delete from league_ledger where season_year = ${year} and format = ${format}::format
  `);

  await db.execute(sql`
    insert into league_ledger
      (season_year, format, player_id, game_id, played_on,
       member_rating, opponent_rating, score, expected, points, running_total)
    with member_games as (
      select
        m.player_id,
        g.id as game_id,
        g.played_on,
        -- The PGN's Elo tags are the contemporaneous ratings; the monthly FIDE
        -- list is the fallback where a tag is missing.
        coalesce(
          case when g.white_player_id = m.player_id then g.white_elo else g.black_elo end,
          asof_member.rating
        ) as member_rating,
        coalesce(
          case when g.white_player_id = m.player_id then g.black_elo else g.white_elo end,
          asof_opponent.rating
        ) as opponent_rating,
        case
          when g.white_player_id = m.player_id then
            case g.result when '1-0' then 1.0 when '0-1' then 0.0 else 0.5 end
          else
            case g.result when '0-1' then 1.0 when '1-0' then 0.0 else 0.5 end
        end as score
      from league_memberships m
      join games g
        on g.format = ${format}::format
       and (g.white_player_id = m.player_id or g.black_player_id = m.player_id)
       and g.played_on >= m.joined_on
       and g.played_on <= ${endsOn}::date
      left join lateral (
        select rating from player_ratings pr
        where pr.player_id = m.player_id
          and pr.format = ${format}::format
          and pr.period <= g.played_on
        order by pr.period desc
        limit 1
      ) asof_member on true
      left join lateral (
        select rating from player_ratings pr
        where pr.player_id = case when g.white_player_id = m.player_id
                                 then g.black_player_id else g.white_player_id end
          and pr.format = ${format}::format
          and pr.period <= g.played_on
        order by pr.period desc
        limit 1
      ) asof_opponent on true
      where m.season_year = ${year} and m.format = ${format}::format
    ),
    scored as (
      select
        player_id, game_id, played_on, member_rating, opponent_rating, score,
        1.0 / (1.0 + power(10.0, (opponent_rating - member_rating) / 400.0)) as expected
      from member_games
      -- Both ratings must be known, or there is no bar to measure against.
      where member_rating is not null and opponent_rating is not null
    ),
    pointed as (
      select *, ${k} * (score - expected) as points
      from scored
    )
    select
      ${year}, ${format}::format, player_id, game_id, played_on,
      member_rating, opponent_rating, score, expected, points,
      sum(points) over (
        partition by player_id order by played_on, game_id
        rows between unbounded preceding and current row
      ) as running_total
    from pointed
  `);

  // --- 3. Standings --------------------------------------------------------
  await db.execute(sql`
    insert into league_standings
      (season_year, format, player_id, points, points_per_game, games,
       wins, draws, losses, rank, previous_rank, computed_at)
    with totals as (
      select
        player_id,
        sum(points) as net,
        count(*) as games,
        count(*) filter (where score = 1.0) as wins,
        count(*) filter (where score = 0.5) as draws,
        count(*) filter (where score = 0.0) as losses
      from league_ledger
      where season_year = ${year} and format = ${format}::format
      group by player_id
    )
    select
      ${year}, ${format}::format, t.player_id,
      ${startingPoints} + t.net,
      t.net / t.games,
      t.games, t.wins, t.draws, t.losses,
      rank() over (order by t.net desc),
      existing.rank,
      now()
    from totals t
    left join league_standings existing
      on existing.season_year = ${year}
     and existing.format = ${format}::format
     and existing.player_id = t.player_id
    on conflict (season_year, format, player_id) do update
      set points = excluded.points,
          points_per_game = excluded.points_per_game,
          games = excluded.games,
          wins = excluded.wins,
          draws = excluded.draws,
          losses = excluded.losses,
          previous_rank = league_standings.rank,
          rank = excluded.rank,
          computed_at = now()
  `);

  const [counts] = await db.execute(sql`
    select
      (select count(*) from league_memberships
        where season_year = ${year} and format = ${format}::format) as members,
      (select count(*) from league_memberships
        where season_year = ${year} and format = ${format}::format
          and status = 'dormant') as dormant,
      (select count(*) from league_ledger
        where season_year = ${year} and format = ${format}::format) as ledger,
      (select count(*) from league_standings
        where season_year = ${year} and format = ${format}::format) as standings
  `).then((r: { rows: Record<string, unknown>[] }) => r.rows);

  console.log(
    `${year} ${format}: ${counts.members} members (${counts.dormant} dormant), ` +
      `${counts.ledger} scoring games, ${counts.standings} in the table`,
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
