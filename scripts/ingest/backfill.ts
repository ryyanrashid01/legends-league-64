/**
 * Backfill historical over-the-board games from the Lichess Broadcasts dataset
 * on Hugging Face.
 *
 *   bun run ingest:backfill                 # everything
 *   bun run ingest:backfill --from 2024-01  # from a month onward
 *   bun run ingest:backfill --from 2025-01 --to 2025-11
 *   bun run ingest:backfill --dry-run       # parse and report, store nothing
 *
 * Why this and not the broadcast API: the dataset is the same games, already
 * collected, partitioned by month as Parquet. Replaying years of history
 * through an API that asks for one request at a time would take thousands of
 * sequential calls. The API's job is everything *since* the dataset's last
 * refresh, and from then on.
 *
 * Licence: the dataset is CC-BY-SA-4.0 — attribution required, and share-alike
 * on anything that counts as an adaptation of the database. Credit Lichess
 * visibly and do not redistribute the raw corpus under other terms.
 */
import { eq } from "drizzle-orm";
import { mkdir, stat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  asyncBufferFromFile,
  asyncBufferFromUrl,
  parquetReadObjects,
} from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { connect } from "@/db/connect";
import { games as gamesTable, ingestRuns } from "@/db/schema";
import {
  prepareGame,
  recordUnmatched,
  upsertPlayersFromGames,
  type PreparedGame,
  type SkipReason,
} from "@/lib/ingest/games";

const DATASET = "Lichess/tournament-chess-games";
const CACHE_DIR = ".cache/hf";
const ROWS_PER_CHUNK = 20_000;
const INSERT_BATCH = 1_000;

/** Columns we actually use. Leaving out `movetext` cuts the download enormously. */
const COLUMNS = [
  "Event",
  "Site",
  "White",
  "Black",
  "Result",
  "WhiteTitle",
  "BlackTitle",
  "WhiteFideId",
  "BlackFideId",
  "WhiteElo",
  "BlackElo",
  "UTCDate",
  "ECO",
  "TimeControl",
  "Board",
  "Variant",
  "GameURL",
] as const;

interface Args {
  from?: string;
  to?: string;
  dryRun: boolean;
  /**
   * Cache whole shards on disk instead of reading them over HTTP range
   * requests. Range reads fetch only the column chunks we ask for, which skips
   * `movetext` — roughly four fifths of every file. Downloading is the fallback
   * for a flaky connection, at about 30 MB a month.
   */
  download: boolean;
}

function parseArgs(argv: readonly string[]): Args {
  const args: Args = { dryRun: false, download: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === "--dry-run") args.dryRun = true;
    else if (flag === "--download") args.download = true;
    else if (flag === "--from") args.from = argv[(i += 1)];
    else if (flag === "--to") args.to = argv[(i += 1)];
  }
  return args;
}

/** "data/year=2025/month=03/train-....parquet" -> "2025-03" */
function monthOf(path: string): string | null {
  const m = path.match(/year=(\d{4})\/month=(\d{2})/);
  return m ? `${m[1]}-${m[2]}` : null;
}

async function listShards(args: Args): Promise<{ path: string; month: string }[]> {
  const response = await fetch(`https://huggingface.co/api/datasets/${DATASET}`);
  if (!response.ok) {
    throw new Error(`Hugging Face API returned ${response.status}`);
  }
  const body = (await response.json()) as {
    siblings?: { rfilename: string }[];
  };

  return (body.siblings ?? [])
    .map((s) => s.rfilename)
    .filter((path) => path.endsWith(".parquet"))
    .map((path) => ({ path, month: monthOf(path) }))
    .filter((s): s is { path: string; month: string } => s.month !== null)
    .filter((s) => (args.from ? s.month >= args.from : true))
    .filter((s) => (args.to ? s.month <= args.to : true))
    .sort((a, b) => a.month.localeCompare(b.month));
}

function shardUrl(path: string): string {
  return `https://huggingface.co/datasets/${DATASET}/resolve/main/${path}`;
}

/** Download once, then reuse. Shards for past months never change. */
async function ensureShard(path: string): Promise<string> {
  const local = `${CACHE_DIR}/${path.replace(/\//g, "__")}`;
  try {
    const existing = await stat(local);
    if (existing.size > 0) return local;
  } catch {
    // not cached yet
  }

  const response = await fetch(shardUrl(path));
  if (!response.ok || !response.body) {
    throw new Error(`Download failed for ${path}: ${response.status}`);
  }
  await pipeline(
    Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
    createWriteStream(local),
  );
  return local;
}

/** Parquet gives dates as Date, string, or days-since-epoch depending on shard. */
function toIsoDate(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "number") {
    return new Date(value * 86_400_000).toISOString().slice(0, 10);
  }
  if (typeof value === "string") return value.slice(0, 10) || null;
  return null;
}

function toInt(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "bigint" ? Number(value) : Number(value);
  return Number.isFinite(n) ? n : null;
}

function str(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { db, pool } = connect();
  await mkdir(CACHE_DIR, { recursive: true });

  const [run] = await db
    .insert(ingestRuns)
    .values({ job: "hf_backfill", note: JSON.stringify(args) })
    .returning({ id: ingestRuns.id });

  const shards = await listShards(args);
  console.log(`${shards.length} monthly shards to process`);

  let seen = 0;
  let inserted = 0;
  let noFideId = 0;
  const skipped: Record<SkipReason, number> = {
    non_standard_variant: 0,
    no_result: 0,
    missing_player: 0,
  };
  const byFormat: Record<string, number> = {};

  for (const shard of shards) {
    const file = args.download
      ? await asyncBufferFromFile(await ensureShard(shard.path))
      : await asyncBufferFromUrl({ url: shardUrl(shard.path) });

    let offset = 0;
    let pending: PreparedGame[] = [];

    const flush = async () => {
      if (pending.length === 0) return;
      if (!args.dryRun) {
        await upsertPlayersFromGames(db, pending);

        const unresolved = pending.flatMap((g) => [
          ...(g.whiteFideId ? [] : [{ rawName: g.whiteName, fideId: null }]),
          ...(g.blackFideId ? [] : [{ rawName: g.blackName, fideId: null }]),
        ]);
        await recordUnmatched(db, unresolved);

        const rows = await db
          .insert(gamesTable)
          .values(pending)
          .onConflictDoNothing({ target: gamesTable.externalKey })
          .returning({ id: gamesTable.id });
        inserted += rows.length;
      }
      pending = [];
    };

    // Stream the shard in chunks so a big month never sits in memory whole.
    for (;;) {
      const rows = await parquetReadObjects({
        file,
        columns: [...COLUMNS],
        compressors,
        rowStart: offset,
        rowEnd: offset + ROWS_PER_CHUNK,
      });
      if (rows.length === 0) break;

      for (const row of rows) {
        seen += 1;
        const outcome = prepareGame({
          source: "hf_backfill",
          sourceRef: shard.month,
          event: str(row.Event),
          site: str(row.Site),
          playedOn: toIsoDate(row.UTCDate),
          board: str(row.Board),
          timeControl: str(row.TimeControl),
          variant: str(row.Variant),
          white: String(row.White ?? ""),
          black: String(row.Black ?? ""),
          whiteFideId: str(row.WhiteFideId),
          blackFideId: str(row.BlackFideId),
          whiteElo: toInt(row.WhiteElo),
          blackElo: toInt(row.BlackElo),
          whiteTitle: str(row.WhiteTitle),
          blackTitle: str(row.BlackTitle),
          result: str(row.Result),
          eco: str(row.ECO),
          gameUrl: str(row.GameURL),
        });

        if (!outcome.ok) {
          skipped[outcome.reason] += 1;
          continue;
        }
        byFormat[outcome.game.format ?? "unclassified"] =
          (byFormat[outcome.game.format ?? "unclassified"] ?? 0) + 1;
        if (!outcome.game.whiteFideId || !outcome.game.blackFideId) {
          noFideId += 1;
        }

        pending.push(outcome.game);
        if (pending.length >= INSERT_BATCH) await flush();
      }

      offset += rows.length;
      if (rows.length < ROWS_PER_CHUNK) break;
    }

    await flush();
    console.log(
      `${shard.month}  seen ${seen.toLocaleString()}  stored ${inserted.toLocaleString()}`,
    );
  }

  await db
    .update(ingestRuns)
    .set({
      finishedAt: new Date(),
      ok: true,
      gamesSeen: seen,
      gamesInserted: inserted,
      note: JSON.stringify({ args, skipped, byFormat, noFideId }),
    })
    .where(eq(ingestRuns.id, run.id));

  console.log("\n--- backfill summary ---");
  console.log(`rows seen          ${seen.toLocaleString()}`);
  console.log(`games stored       ${inserted.toLocaleString()}`);
  console.log(`by format          ${JSON.stringify(byFormat)}`);
  console.log(`skipped            ${JSON.stringify(skipped)}`);
  console.log(`at least one id missing  ${noFideId.toLocaleString()}`);

  await pool.end();
}


main().catch((error) => {
  console.error(error);
  process.exit(1);
});
