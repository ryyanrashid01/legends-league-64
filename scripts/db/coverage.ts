/**
 * Report what the season's coverage actually looks like.
 *
 *   bun run coverage --year 2026
 *   bun run coverage --year 2026 --format classical
 *
 * "There seem to be gaps" is not something you can act on. This turns it into
 * numbers: which months are thin, which players look under-covered against
 * their own activity, and which events are in the data at all.
 */
import { sql } from "drizzle-orm";
import { connect } from "@/db/connect";

const argv = process.argv.slice(2);
let year = new Date().getUTCFullYear();
let only: string | null = null;
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === "--year") year = Number.parseInt(argv[(i += 1)], 10);
  else if (argv[i] === "--format") only = argv[(i += 1)];
}

const { db, pool } = connect();
const fmt = only ? sql`and g.format = ${only}::format` : sql``;

const rows = async (q: Parameters<typeof db.execute>[0]) =>
  ((await db.execute(q)) as { rows: Record<string, unknown>[] }).rows;

const bar = (n: number, max: number, width = 28) =>
  "█".repeat(Math.max(n > 0 ? 1 : 0, Math.round((n / Math.max(max, 1)) * width)));

console.log(`\n=== ${year} coverage ===\n`);

// --- Month by month -------------------------------------------------------
const months = await rows(sql`
  select to_char(g.played_on, 'YYYY-MM') as month,
         count(*)::int as games,
         count(distinct g.source_ref)::int as rounds
  from games g
  where g.played_on >= ${`${year}-01-01`}::date
    and g.played_on <= ${`${year}-12-31`}::date
    and g.variant is null
    ${fmt}
  group by 1 order by 1
`);
const maxGames = Math.max(...months.map((m) => Number(m.games)), 1);

console.log("Games by month (a quiet month in elite chess is suspicious):");
for (const m of months) {
  const n = Number(m.games);
  console.log(
    `  ${m.month}  ${String(n).padStart(5)}  ${String(m.rounds).padStart(4)}r  ${bar(n, maxGames)}`,
  );
}
const present = new Set(months.map((m) => String(m.month)));
const missing = Array.from({ length: 12 }, (_, i) =>
  `${year}-${String(i + 1).padStart(2, "0")}`,
).filter((m) => !present.has(m) && m <= new Date().toISOString().slice(0, 7));
if (missing.length > 0) console.log(`  MISSING ENTIRELY: ${missing.join(", ")}`);

// --- Per member -----------------------------------------------------------
const players = await rows(sql`
  select p.name,
         s.format,
         s.games::int as scoring,
         count(distinct to_char(g.played_on, 'YYYY-MM'))::int as active_months
  from league_standings s
  join players p on p.id = s.player_id
  left join games g
    on g.variant is null
   and g.format = s.format
   and (g.white_player_id = s.player_id or g.black_player_id = s.player_id)
   and g.played_on between ${`${year}-01-01`}::date and ${`${year}-12-31`}::date
  where s.season_year = ${year} ${only ? sql`and s.format = ${only}::format` : sql``}
  group by 1,2,3
  order by s.games asc
  limit 14
`);
console.log("\nThinnest members (few games, or few months active):");
for (const p of players) {
  console.log(
    `  ${String(p.name).slice(0, 26).padEnd(28)} ${String(p.format).padEnd(10)}` +
      `${String(p.scoring).padStart(4)} games  ${p.active_months} active months`,
  );
}

// --- What is still unresolved --------------------------------------------
const unresolved = await rows(sql`
  select coalesce(g.event, '(none)') as event, count(*)::int as games
  from games g
  where g.played_on >= ${`${year}-01-01`}::date
    and g.format is null and g.variant is null
  group by 1 order by 2 desc limit 8
`);
console.log(`\nStill unclassified (no structural format, so they never score):`);
if (unresolved.length === 0) console.log("  none");
for (const u of unresolved) {
  console.log(`  ${String(u.games).padStart(5)}  ${String(u.event).slice(0, 62)}`);
}

// --- Biggest events we do have -------------------------------------------
const events = await rows(sql`
  select g.event, g.format::text as format, count(*)::int as games,
         min(g.played_on)::text as from_date
  from games g
  join players p on p.id in (g.white_player_id, g.black_player_id)
  where g.played_on between ${`${year}-01-01`}::date and ${`${year}-12-31`}::date
    and g.variant is null
    and ((g.white_player_id = p.id and g.white_elo >= 2700)
      or (g.black_player_id = p.id and g.black_elo >= 2700))
  group by 1,2 order by 3 desc limit 14
`);
console.log("\nElite events present (check your mental list against this):");
for (const e of events) {
  console.log(
    `  ${String(e.games).padStart(4)}  ${String(e.format).padEnd(10)} ${e.from_date}  ${String(e.event).slice(0, 52)}`,
  );
}

await pool.end();
