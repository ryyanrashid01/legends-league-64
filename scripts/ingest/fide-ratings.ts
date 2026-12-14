/**
 * Ingest a FIDE monthly rating list.
 *
 *   bun run ingest:fide                      # all three formats, current month
 *   bun run ingest:fide --format classical
 *   bun run ingest:fide --period 2026-12-01
 *
 * FIDE publishes the full lists as zipped XML, free and officially, one file per
 * rating pool. They give us three things nothing else does:
 *
 *  1. The real ratings the Legends League measures every member against.
 *  2. The 2700 gate, and therefore who is in the league and from what date.
 *  3. FIDE's own count of games played in the period — which we diff against the
 *     games we actually ingested to report honest per-player coverage, instead
 *     of quietly presenting a partial season as a complete one.
 *
 * The list is a snapshot with no period stamped inside it, so the period is
 * passed in and defaults to the first of the current month.
 */
import { unzipSync } from "fflate";
import { sql } from "drizzle-orm";
import { connect } from "@/db/connect";
import { ingestRuns, players } from "@/db/schema";
import { normaliseName } from "@/lib/ingest/parse";

const FORMAT_SLUGS = {
  classical: "standard",
  rapid: "rapid",
  blitz: "blitz",
} as const;

const MONTHS = [
  "jan", "feb", "mar", "apr", "may", "jun",
  "jul", "aug", "sep", "oct", "nov", "dec",
] as const;

/**
 * FIDE publishes every past monthly list, not just the current one.
 *
 *   current   https://ratings.fide.com/download/standard_rating_list_xml.zip
 *   archive   https://ratings.fide.com/download/standard_jan26frl_xml.zip
 *
 * The archive is what makes a season computable without reading a single
 * game: a player's rating change across a period is, by definition,
 * K x sum(score - expected) against their real rating — which is exactly what
 * the Legends League scores. Twelve downloads describe a year completely,
 * where crawling the games that produced it never can.
 */
function listUrl(format: Format, period: string): string {
  const [year, month] = period.split("-");
  const slug = FORMAT_SLUGS[format];
  const mon = MONTHS[Number.parseInt(month, 10) - 1];
  const yy = year.slice(2);
  return `https://ratings.fide.com/download/${slug}_${mon}${yy}frl_xml.zip`;
}

type Format = keyof typeof FORMAT_SLUGS;

const BATCH = 2_000;

interface FideRow {
  fideId: string;
  name: string;
  country: string | null;
  sex: string | null;
  title: string | null;
  rating: number | null;
  games: number;
  k: number | null;
  birthYear: number | null;
}

/** Pull one tag's text out of a `<player>` block. */
function tag(block: string, name: string): string | null {
  const match = block.match(new RegExp(`<${name}>([^<]*)</${name}>`));
  if (!match) return null;
  const value = match[1].trim();
  return value === "" ? null : value;
}

function intOf(value: string | null): number | null {
  if (value === null) return null;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : null;
}

/**
 * The list is ~200 MB of XML with well over a million players, so it is walked
 * block by block rather than parsed into a tree.
 */
function* readPlayers(xml: string): Generator<FideRow> {
  const open = "<player>";
  const close = "</player>";
  let at = 0;

  for (;;) {
    const start = xml.indexOf(open, at);
    if (start === -1) return;
    const end = xml.indexOf(close, start);
    if (end === -1) return;

    const block = xml.slice(start + open.length, end);
    at = end + close.length;

    const fideId = tag(block, "fideid");
    const name = tag(block, "name");
    if (!fideId || !name) continue;

    yield {
      fideId,
      name,
      country: tag(block, "country"),
      sex: tag(block, "sex"),
      title: tag(block, "title"),
      rating: intOf(tag(block, "rating")),
      games: intOf(tag(block, "games")) ?? 0,
      k: intOf(tag(block, "k")),
      birthYear: intOf(tag(block, "birthday")),
    };
  }
}

function firstOfThisMonth(): string {
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${now.getUTCFullYear()}-${month}-01`;
}

async function ingestFormat(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  format: Format,
  period: string,
): Promise<{ seen: number; rated: number }> {
  const url = listUrl(format, period.slice(0, 7));
  process.stdout.write(`${format} ${period.slice(0, 7)}: downloading\n`);

  const response = await fetch(url);
  if (!response.ok) throw new Error(`FIDE returned ${response.status} for ${url}`);

  const zipped = new Uint8Array(await response.arrayBuffer());
  const entries = unzipSync(zipped);
  const xmlName = Object.keys(entries).find((n) => n.endsWith(".xml"));
  if (!xmlName) throw new Error(`No XML inside ${url}`);

  const xml = new TextDecoder().decode(entries[xmlName]);
  process.stdout.write(`${format}: parsing ${(xml.length / 1e6).toFixed(0)} MB\n`);

  let seen = 0;
  let rated = 0;
  let playerBatch: Parameters<typeof buildPlayer>[0][] = [];
  let ratingBatch: {
    fideId: string;
    period: string;
    format: Format;
    rating: number;
    games: number;
    kFactor: number | null;
  }[] = [];

  const flush = async () => {
    if (playerBatch.length > 0) {
      await db
        .insert(players)
        .values(playerBatch.map(buildPlayer))
        .onConflictDoUpdate({
          target: players.fideId,
          set: {
            name: sql`excluded.name`,
            nameKey: sql`excluded.name_key`,
            federation: sql`coalesce(excluded.federation, ${players.federation})`,
            title: sql`coalesce(excluded.title, ${players.title})`,
            sex: sql`coalesce(excluded.sex, ${players.sex})`,
            birthYear: sql`coalesce(excluded.birth_year, ${players.birthYear})`,
            updatedAt: sql`now()`,
          },
        });
      playerBatch = [];
    }

    if (ratingBatch.length > 0) {
      // Join to the surrogate id via a sub-select so we never hold the whole
      // fideId -> id map in memory.
      await db.execute(sql`
        insert into player_ratings (player_id, period, format, rating, games, k_factor)
        select p.id, v.period::date, v.format::format, v.rating::int, v.games::int, v.k_factor::int
        from (values ${sql.join(
          ratingBatch.map(
            (r) =>
              sql`(${r.fideId}, ${r.period}, ${r.format}, ${r.rating}, ${r.games}, ${r.kFactor})`,
          ),
          sql`, `,
        )}) as v(fide_id, period, format, rating, games, k_factor)
        join players p on p.fide_id = v.fide_id
        on conflict (player_id, period, format) do update
          set rating = excluded.rating,
              games = excluded.games,
              k_factor = excluded.k_factor
      `);
      ratingBatch = [];
    }
  };

  for (const row of readPlayers(xml)) {
    seen += 1;
    playerBatch.push(row);

    if (row.rating !== null) {
      rated += 1;
      ratingBatch.push({
        fideId: row.fideId,
        period,
        format,
        rating: row.rating,
        games: row.games,
        kFactor: row.k,
      });
    }

    if (playerBatch.length >= BATCH) await flush();
  }
  await flush();

  return { seen, rated };
}

function buildPlayer(row: FideRow) {
  return {
    fideId: row.fideId,
    name: row.name,
    nameKey: normaliseName(row.name),
    federation: row.country,
    title: row.title,
    sex: row.sex,
    birthYear: row.birthYear,
  };
}

async function main() {
  const argv = process.argv.slice(2);
  let period = firstOfThisMonth();
  let only: Format | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--period") period = argv[(i += 1)];
    else if (argv[i] === "--format") only = argv[(i += 1)] as Format;
  }

  const formats = (only ? [only] : Object.keys(FORMAT_SLUGS)) as Format[];
  const { db, pool } = connect();

  const [run] = await db
    .insert(ingestRuns)
    .values({ job: "fide_ratings", note: JSON.stringify({ period, formats }) })
    .returning({ id: ingestRuns.id });

  const summary: Record<string, { seen: number; rated: number }> = {};
  for (const format of formats) {
    summary[format] = await ingestFormat(db, format, period);
    console.log(
      `${format}: ${summary[format].seen.toLocaleString()} players, ` +
        `${summary[format].rated.toLocaleString()} rated in ${period}`,
    );
  }

  await db
    .update(ingestRuns)
    .set({
      finishedAt: new Date(),
      ok: true,
      note: JSON.stringify({ period, summary }),
    })
    .where(sql`${ingestRuns.id} = ${run.id}`);

  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
