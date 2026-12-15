import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";

export type Format = "classical" | "rapid" | "blitz";
export const FORMATS: Format[] = ["classical", "rapid", "blitz"];

export function isFormat(value: string): value is Format {
  return (FORMATS as string[]).includes(value);
}

async function rows<T>(query: Parameters<typeof db.execute>[0]): Promise<T[]> {
  const result = (await db.execute(query)) as { rows: T[] };
  return result.rows;
}

export interface SeasonOption {
  year: number;
  format: Format;
  members: number;
}

/** Seasons that actually have a table, newest first. */
export async function getSeasons(): Promise<SeasonOption[]> {
  return rows<SeasonOption>(sql`
    select s.year, s.format, count(st.player_id)::int as members
    from seasons s
    join league_standings st
      on st.season_year = s.year and st.format = s.format
    group by s.year, s.format
    having count(st.player_id) > 0
    order by s.year desc, s.format
  `);
}

export interface LeagueRow {
  playerId: number;
  fideId: string;
  name: string;
  federation: string | null;
  title: string | null;
  rank: number;
  previousRank: number | null;
  points: number;
  pointsPerGame: number;
  games: number;
  /** Of `points`, how much comes from games since the last FIDE list. */
  livePoints: number;
  liveGames: number;
  /** Rating change over the most recent published FIDE period. */
  recentChange: number;
  recentGames: number;
  wins: number;
  draws: number;
  losses: number;
  joinedOn: string;
  entryRating: number;
  peakRating: number | null;
  status: "active" | "dormant";
  /** Has enough games to be in the running for the season title. */
  titleEligible: boolean;
  /** Most recent results first: 1 win, 0.5 draw, 0 loss. */
  form: number[];
}

export async function getLeagueTable(
  year: number,
  format: Format,
): Promise<LeagueRow[]> {
  return rows<LeagueRow>(sql`
    select
      st.player_id       as "playerId",
      p.fide_id          as "fideId",
      p.name,
      p.federation,
      p.title,
      st.rank,
      st.previous_rank   as "previousRank",
      st.points::float8,
      st.points_per_game::float8 as "pointsPerGame",
      st.games, st.wins, st.draws, st.losses,
      st.live_points::float8 as "livePoints",
      st.live_games as "liveGames",
      st.recent_change::float8 as "recentChange",
      st.recent_games as "recentGames",
      m.joined_on::text  as "joinedOn",
      m.entry_rating     as "entryRating",
      m.peak_rating      as "peakRating",
      m.status,
      st.title_eligible as "titleEligible",
      coalesce(form.results, '{}') as form
    from league_standings st
    join players p on p.id = st.player_id
    join league_memberships m
      on m.season_year = st.season_year
     and m.format = st.format
     and m.player_id = st.player_id
    left join lateral (
      select array_agg(score order by played_on desc, id desc) as results
      from (
        select score, played_on, id
        from league_ledger l
        where l.season_year = st.season_year
          and l.format = st.format
          and l.player_id = st.player_id
        order by played_on desc, id desc
        limit 5
      ) recent
    ) form on true
    where st.season_year = ${year} and st.format = ${format}::format
    order by st.rank, p.name
  `);
}

/**
 * The same league, counting only games between two members.
 *
 * "Who is beating other 2700s" is a different question from "who gained the
 * most", and the answer cannot come from the rating lists: FIDE publishes a
 * change per period, not a breakdown by opponent. So this one is built from
 * the ledger.
 *
 * That normally means partial coverage, but this is the case where coverage is
 * strongest — two 2700s meeting is almost always a relayed event, while the
 * games that go missing are opens and team leagues against lower-rated
 * opposition, which this view excludes anyway.
 */
export async function getEliteTable(
  year: number,
  format: Format,
): Promise<LeagueRow[]> {
  return rows<LeagueRow>(sql`
    with elite as (
      select
        l.player_id,
        l.points,
        l.score,
        l.played_on,
        l.id
      from league_ledger l
      join games g on g.id = l.game_id and not g.unplayed
      join league_memberships opponent
        on opponent.season_year = l.season_year
       and opponent.format = l.format
       and opponent.player_id = case
             when g.white_player_id = l.player_id then g.black_player_id
             else g.white_player_id
           end
      where l.season_year = ${year} and l.format = ${format}::format
    ),
    totals as (
      select
        player_id,
        sum(points)::float8 as net,
        count(*)::int as games,
        count(*) filter (where score = 1.0)::int as wins,
        count(*) filter (where score = 0.5)::int as draws,
        count(*) filter (where score = 0.0)::int as losses
      from elite group by player_id
    )
    select
      t.player_id          as "playerId",
      p.fide_id            as "fideId",
      p.name, p.federation, p.title,
      rank() over (order by t.net desc) as rank,
      null::int            as "previousRank",
      (2700 + t.net)::float8 as points,
      (t.net / t.games)::float8 as "pointsPerGame",
      t.games, t.wins, t.draws, t.losses,
      0::float8            as "livePoints",
      0                    as "liveGames",
      0::float8            as "recentChange",
      0                    as "recentGames",
      m.joined_on::text    as "joinedOn",
      m.entry_rating       as "entryRating",
      m.peak_rating        as "peakRating",
      m.status,
      -- Far fewer games qualify here, so the title bar is proportionally lower.
      (t.games >= 8)       as "titleEligible",
      coalesce(form.results, '{}') as form
    from totals t
    join players p on p.id = t.player_id
    join league_memberships m
      on m.season_year = ${year} and m.format = ${format}::format
     and m.player_id = t.player_id
    left join lateral (
      select array_agg(score order by played_on desc, id desc) as results
      from (
        select score, played_on, id from elite e
        where e.player_id = t.player_id
        order by played_on desc, id desc limit 5
      ) recent
    ) form on true
    order by rank, p.name
  `);
}

export interface PerformanceRow {
  playerId: number;
  fideId: string;
  name: string;
  title: string | null;
  federation: string | null;
  rank: number | null;
  rating: number;
  ratingLower: number;
  ratingUpper: number;
  standardError: number;
  games: number;
  score: number;
  opponentAverage: number;
  qualified: boolean;
}

export async function getPerformanceTable(
  year: number,
  format: Format,
): Promise<PerformanceRow[]> {
  return rows<PerformanceRow>(sql`
    select
      pr.player_id         as "playerId",
      p.fide_id            as "fideId",
      p.name, p.title, p.federation,
      pr.rank,
      pr.rating::float8,
      pr.rating_lower::float8  as "ratingLower",
      pr.rating_upper::float8  as "ratingUpper",
      pr.standard_error::float8 as "standardError",
      pr.games,
      pr.score::float8,
      pr.opponent_average::float8 as "opponentAverage",
      pr.qualified
    from performance_ratings pr
    join players p on p.id = pr.player_id
    where pr.format = ${format}::format and pr."window" = ${String(year)}
    order by pr.qualified desc, pr.rating_lower desc
  `);
}

export interface SeasonParams {
  entryThreshold: number;
  kFactor: number;
  performanceMinGames: number;
  titleMinGames: number;
}

export async function getSeasonParams(
  year: number,
  format: Format,
): Promise<SeasonParams | null> {
  const [row] = await rows<SeasonParams>(sql`
    select entry_threshold as "entryThreshold",
           k_factor as "kFactor",
           performance_min_games as "performanceMinGames",
           title_min_games as "titleMinGames"
    from seasons where year = ${year} and format = ${format}::format
  `);
  return row ?? null;
}

export interface PlayerProfile {
  playerId: number;
  fideId: string;
  name: string;
  title: string | null;
  federation: string | null;
  birthYear: number | null;
  ratings: { format: Format; rating: number; games: number }[];
}

export async function getPlayer(fideId: string): Promise<PlayerProfile | null> {
  const [player] = await rows<Omit<PlayerProfile, "ratings">>(sql`
    select id as "playerId", fide_id as "fideId", name, title, federation,
           birth_year as "birthYear"
    from players where fide_id = ${fideId}
  `);
  if (!player) return null;

  const ratings = await rows<{ format: Format; rating: number; games: number }>(sql`
    select distinct on (format) format, rating, games
    from player_ratings
    where player_id = ${player.playerId}
    order by format, period desc
  `);

  return { ...player, ratings };
}

export interface PlayerSeason {
  year: number;
  format: Format;
  rank: number;
  points: number;
  games: number;
  status: "active" | "dormant";
}

/** Every season and format this player has a table row in, newest first. */
export async function getPlayerSeasons(
  playerId: number,
): Promise<PlayerSeason[]> {
  return rows<PlayerSeason>(sql`
    select st.season_year as year, st.format, st.rank,
           st.points::float8, st.games, m.status
    from league_standings st
    join league_memberships m
      on m.season_year = st.season_year
     and m.format = st.format
     and m.player_id = st.player_id
    where st.player_id = ${playerId}
    order by st.season_year desc, st.format
  `);
}

export interface LedgerEntry {
  gameId: number;
  playedOn: string;
  memberRating: number;
  opponentRating: number;
  opponentName: string | null;
  opponentFideId: string | null;
  score: number;
  expected: number;
  points: number;
  runningTotal: number;
  event: string | null;
  /** No moves were played: a forfeit, scored at zero. */
  unplayed: boolean;
  /** The opponent is also a league member this season. */
  opponentIsMember: boolean;
}

/** Every scoring game of a season, so any figure can be traced to one game. */
export async function getPlayerLedger(
  playerId: number,
  year: number,
  format: Format,
): Promise<LedgerEntry[]> {
  return rows<LedgerEntry>(sql`
    select
      l.game_id              as "gameId",
      l.played_on::text      as "playedOn",
      l.member_rating        as "memberRating",
      l.opponent_rating      as "opponentRating",
      opp.name               as "opponentName",
      opp.fide_id            as "opponentFideId",
      l.score::float8,
      l.expected::float8,
      l.points::float8,
      l.running_total::float8 as "runningTotal",
      g.event,
      g.unplayed,
      (opponent_membership.player_id is not null) as "opponentIsMember"
    from league_ledger l
    join games g on g.id = l.game_id
    left join players opp on opp.id = case
      when g.white_player_id = l.player_id then g.black_player_id
      else g.white_player_id end
    left join league_memberships opponent_membership
      on opponent_membership.season_year = l.season_year
     and opponent_membership.format = l.format
     and opponent_membership.player_id = opp.id
    where l.player_id = ${playerId}
      and l.season_year = ${year}
      and l.format = ${format}::format
    -- Newest first: the running total then reads downward from where the
    -- player stands now, instead of making the reader scroll to find it.
    order by l.played_on desc, l.game_id desc
  `);
}

export interface Coverage {
  games: number;
  players: number;
  seasons: number;
  lastGame: string | null;
}

/** Headline figures for the footer — what the site is actually standing on. */
export async function getCoverage(): Promise<Coverage> {
  const [row] = await rows<Coverage>(sql`
    select
      (select count(*) from games)::int as games,
      (select count(*) from players)::int as players,
      (select count(distinct season_year) from league_standings)::int as seasons,
      (select max(played_on)::text from games) as "lastGame"
  `);
  return row;
}
