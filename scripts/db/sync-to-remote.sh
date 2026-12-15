#!/usr/bin/env bash
#
# Copy the rows a deployed site actually reads from the local database to a
# remote one (Neon, for the staging deploy).
#
#   bash scripts/db/sync-to-remote.sh           # the current season only
#   SEASON=2025 bash scripts/db/sync-to-remote.sh
#
# Deliberately not a full dump. The local corpus is ~850,000 games, most of
# which never score — and `games.pgn` holds the movetext, which is the bulk of
# the bytes. The site only ever reads games that appear in the ledger, and
# never reads movetext, so both are left behind. What ships is a few thousand
# games and the players they involve.
#
# Reads DATABASE_URL and NEON_DB_URL from .env.local. Neither is ever printed.
set -euo pipefail

cd "$(dirname "$0")/../.."
set -a
# shellcheck disable=SC1091
source ./.env.local
set +a

LOCAL="${DATABASE_URL:?DATABASE_URL not set}"
# One season at a time. The earlier years were ingested before format was
# decided structurally, so they carry guesses this pipeline no longer makes.
SEASON="${SEASON:-2026}"
REMOTE="${NEON_DB_URL:?NEON_DB_URL not set}"

copy() {
  local table="$1" columns="$2" query="$3"
  printf '  %-22s' "$table"
  psql "$LOCAL" -q -c "\\copy ($query) TO STDOUT" \
    | psql "$REMOTE" -q -c "\\copy $table ($columns) FROM STDIN"
  psql "$REMOTE" -tAc "select count(*) from $table"
}

# Bring the remote schema up to date first. Copying rows into a schema that
# is a migration behind produces a site that builds, deploys, and then 500s on
# a column that does not exist — which is exactly what happened.
echo "Migrating remote schema"
DATABASE_URL="$REMOTE" bunx drizzle-kit migrate 2>&1 | tail -1

echo "Syncing season $SEASON"
psql "$REMOTE" -q -c "
  truncate performance_ratings, league_standings, league_ledger,
           league_memberships, games, player_ratings, players,
           seasons, watched_events, broadcast_rounds restart identity cascade;"

echo "Copying (remote row counts):"

copy seasons \
  "year,format,starts_on,ends_on,entry_threshold,starting_points,k_factor,performance_min_games,title_min_games,is_current" \
  "select year,format,starts_on,ends_on,entry_threshold,starting_points,k_factor,performance_min_games,title_min_games,is_current from seasons where year = $SEASON"

# Everyone the site can reach: in a table, in a ledger, or an opponent in one.
LEDGER_GAMES="select game_id from league_ledger where season_year = $SEASON"

PLAYER_SET="
  select player_id from league_standings where season_year = $SEASON
  union select player_id from league_memberships where season_year = $SEASON
  union select player_id from league_ledger where season_year = $SEASON
  union select player_id from performance_ratings where \"window\" like '$SEASON%'
  union select white_player_id from games where id in ($LEDGER_GAMES)
  union select black_player_id from games where id in ($LEDGER_GAMES)
"

copy players \
  "id,fide_id,name,name_key,federation,title,sex,birth_year" \
  "select id,fide_id,name,name_key,federation,title,sex,birth_year
   from players where id in ($PLAYER_SET)"

# Every period of the season, not just the newest. The standings are a rating
# change across the year, so a remote holding one month cannot recompute them —
# which is what stops the pipeline running anywhere but this machine.
copy player_ratings \
  "player_id,period,format,rating,games,k_factor" \
  "select player_id,period,format,rating,games,k_factor
   from player_ratings
   where (period between '${SEASON}-01-01'::date and '${SEASON}-12-31'::date
          or period = (select max(period) from player_ratings))
     and player_id in ($PLAYER_SET)"

# Movetext is dropped: no query selects it, and it is most of the bytes.
copy games \
  "id,source,source_ref,external_key,event,site,played_on,round,format,format_source,time_control,variant,white_player_id,black_player_id,white_name,black_name,white_fide_id,black_fide_id,white_elo,black_elo,white_title,black_title,result,eco,ply_count,unplayed" \
  "select id,source,source_ref,external_key,event,site,played_on,round,format,format_source,time_control,variant,white_player_id,black_player_id,white_name,black_name,white_fide_id,black_fide_id,white_elo,black_elo,white_title,black_title,result,eco,ply_count,unplayed
   from games where id in ($LEDGER_GAMES)"

copy league_memberships \
  "season_year,format,player_id,joined_on,entry_rating,status,dropped_on,peak_rating" \
  "select season_year,format,player_id,joined_on,entry_rating,status,dropped_on,peak_rating from league_memberships where season_year = $SEASON"

copy league_ledger \
  "id,season_year,format,player_id,game_id,played_on,member_rating,opponent_rating,score,expected,points,running_total" \
  "select id,season_year,format,player_id,game_id,played_on,member_rating,opponent_rating,score,expected,points,running_total from league_ledger where season_year = $SEASON"

copy league_standings \
  "season_year,format,player_id,points,points_per_game,games,wins,draws,losses,rank,previous_rank,title_eligible,live_points,live_games,recent_change,recent_games" \
  "select season_year,format,player_id,points,points_per_game,games,wins,draws,losses,rank,previous_rank,title_eligible,live_points,live_games,recent_change,recent_games from league_standings where season_year = $SEASON"

copy performance_ratings \
  "id,player_id,format,\"window\",window_start,window_end,games,score,opponent_average,rating_raw,rating,standard_error,rating_lower,rating_upper,qualified,rank" \
  "select id,player_id,format,\"window\",window_start,window_end,games,score,opponent_average,rating_raw,rating,standard_error,rating_lower,rating_upper,qualified,rank from performance_ratings where \"window\" like '$SEASON%'"

# Which rounds have already been taken. Without it a remote crawl refetches
# every round it has ever seen.
copy broadcast_rounds \
  "round_id,tournament_id,tournament_name,round_name,starts_at,finished,fetched_at,game_count" \
  "select round_id,tournament_id,tournament_name,round_name,starts_at,finished,fetched_at,game_count
   from broadcast_rounds"

copy watched_events \
  "pattern,elite_games,last_seen,source,active" \
  "select pattern,elite_games,last_seen,source,active from watched_events"

# Sequences were reset by the truncate; move them past the copied ids.
psql "$REMOTE" -q -c "
  select setval('games_id_seq', coalesce((select max(id) from games), 1));
  select setval('players_id_seq', coalesce((select max(id) from players), 1));
  select setval('league_ledger_id_seq', coalesce((select max(id) from league_ledger), 1));
  select setval('performance_ratings_id_seq', coalesce((select max(id) from performance_ratings), 1));"

echo "Done."
