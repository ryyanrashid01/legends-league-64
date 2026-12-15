/**
 * Build the per-game ledger for a season, from the games we have.
 *
 *   bun run compute:ledger --year 2026
 *
 * This is the detail layer, not the scoreboard. The league standings come from
 * the FIDE monthly rating lists (see compute-league.ts), because a counting
 * stat built from partial game coverage is wrong rather than merely
 * incomplete. What the ledger gives, coverage permitting, is everything the
 * rating lists cannot: which game produced which points, the form guide, the
 * opponents, and the sample the performance ratings are fitted on.
 *
 * Forfeits are kept and scored at zero. A player who did not appear did not
 * lose a game, and FIDE does not rate the result, so taking points off them
 * would be wrong — but dropping the row silently would leave a reader hunting
 * for a game they know happened. The expectation is still shown, so the row
 * explains itself.
 *
 * Every row is auditable — the expectation each game was scored against is
 * stored alongside it — and the running total is the league points a reader
 * can see explained. Where coverage is thin that total will fall short of the
 * table's, which is a visible gap rather than a silent error.
 */
import { sql } from "drizzle-orm";
import { connect } from "@/db/connect";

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
      select ends_on, k_factor from seasons
      where year = ${year} and format = ${format}::format
    `)) as { rows: Record<string, unknown>[] }
  ).rows;
  if (!season) continue;

  const k = Number(season.k_factor);
  const endsOn = String(season.ends_on);

  await db.execute(sql`
    delete from league_ledger
    where season_year = ${year} and format = ${format}::format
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
        -- A PGN's Elo tags are the players' ratings at the time the game was
        -- played, which is what the expectation needs.
        case when g.white_player_id = m.player_id then g.white_elo else g.black_elo end
          as member_rating,
        case when g.white_player_id = m.player_id then g.black_elo else g.white_elo end
          as opponent_rating,
        case
          when g.white_player_id = m.player_id then
            case g.result when '1-0' then 1.0 when '0-1' then 0.0 else 0.5 end
          else
            case g.result when '0-1' then 1.0 when '1-0' then 0.0 else 0.5 end
        end as score,
        g.unplayed
      from league_memberships m
      join games g
        on g.format = ${format}::format
       and (g.white_player_id = m.player_id or g.black_player_id = m.player_id)
       and g.played_on >= m.joined_on
       and g.played_on <= ${endsOn}::date
       -- Chess960 and Armageddon are not in FIDE's three pools, and a game
       -- whose format was never structurally determined does not score.
       and g.variant is null
       and g.format_source is not null
      where m.season_year = ${year} and m.format = ${format}::format
    ),
    scored as (
      select player_id, game_id, played_on, member_rating, opponent_rating, score,
             unplayed,
             1.0 / (1.0 + power(10.0, (opponent_rating - member_rating) / 400.0)) as expected
      from member_games
      where member_rating is not null and opponent_rating is not null
    ),
    pointed as (
      -- A forfeit carries its expectation for context but moves nothing.
      select *,
             case when unplayed then 0.0 else ${k} * (score - expected) end as points
      from scored
    )
    select
      ${year}, ${format}::format, player_id, game_id, played_on,
      member_rating, opponent_rating, score, expected, points,
      sum(points) over (
        partition by player_id order by played_on, game_id
        rows between unbounded preceding and current row
      )
    from pointed
  `);

  const [row] = (
    (await db.execute(sql`
      select count(*)::int as rows, count(distinct player_id)::int as players
      from league_ledger
      where season_year = ${year} and format = ${format}::format
    `)) as { rows: Record<string, unknown>[] }
  ).rows;

  console.log(
    `${year} ${format}: ${row.rows} ledger rows across ${row.players} players`,
  );
}

await pool.end();
