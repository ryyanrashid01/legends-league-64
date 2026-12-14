/**
 * Pull finished broadcast rounds from the Lichess API.
 *
 *   bun run ingest:broadcasts                  # walk until nothing is new
 *   bun run ingest:broadcasts --pages 20       # cap the walk
 *   bun run ingest:broadcasts --round BlO9e45R # one round, by id
 *   bun run ingest:broadcasts --dry-run
 *
 * The Hugging Face backfill covers history; this covers everything since, and
 * from now on. Three levels, one endpoint each:
 *
 *   /api/broadcast?page=N            tournaments, as newline-delimited JSON
 *   /api/broadcast/{tourId}          that tournament's rounds
 *   /api/broadcast/round/{id}.pgn    the round's games
 *
 * A finished round never changes, so each is fetched exactly once ever and
 * recorded in `broadcast_rounds`. Steady state is a handful of requests a night.
 * In-progress rounds are deliberately skipped: live coverage is the streaming
 * endpoint's job, and a half-finished round would otherwise be stored with
 * games still unresolved.
 */
import { eq, sql } from "drizzle-orm";
import { connect } from "@/db/connect";
import { broadcastRounds, games as gamesTable, ingestRuns } from "@/db/schema";
import {
  LichessClient,
  formatFromFideTc,
  type BroadcastListEntry,
} from "@/lib/ingest/lichess";
import { parsePgn, pgnDateToIso } from "@/lib/ingest/pgn";
import {
  prepareGame,
  recordUnmatched,
  upsertPlayersFromGames,
  type PreparedGame,
  type SkipReason,
} from "@/lib/ingest/games";

interface Args {
  pages: number;
  round?: string;
  dryRun: boolean;
}

function parseArgs(argv: readonly string[]): Args {
  const args: Args = { pages: 10, dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--dry-run") args.dryRun = true;
    else if (argv[i] === "--pages") args.pages = Number(argv[(i += 1)]);
    else if (argv[i] === "--round") args.round = argv[(i += 1)];
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { db, pool } = connect();

  const client = new LichessClient({
    onWait: (ms, reason) =>
      ms >= 5_000 && console.log(`  waiting ${(ms / 1000) | 0}s — ${reason}`),
  });

  const [run] = await db
    .insert(ingestRuns)
    .values({ job: "lichess_broadcasts", note: JSON.stringify(args) })
    .returning({ id: ingestRuns.id });

  let seen = 0;
  let inserted = 0;
  const skipped: Record<SkipReason, number> = {
    non_standard_variant: 0,
    no_result: 0,
    missing_player: 0,
  };

  /** Fetch one round's games and store them. */
  const ingestRound = async (round: {
    roundId: string;
    tournamentId: string;
    tournamentName?: string | null;
    roundName?: string | null;
    startsAt?: number | null;
    fideTc?: string | null;
  }) => {
    const pgn = await client.getPgn(`/api/broadcast/round/${round.roundId}.pgn`);
    const parsed = parsePgn(pgn);
    // Lichess's own classification beats parsing the organiser's free text.
    const tourFormat = formatFromFideTc(round.fideTc);

    const prepared: PreparedGame[] = [];
    for (const game of parsed) {
      seen += 1;
      const t = game.tags;
      const outcome = prepareGame({
        source: "lichess_broadcast",
        sourceRef: round.roundId,
        event: t.BroadcastName ?? t.Event ?? round.tournamentName ?? null,
        site: t.Site ?? null,
        playedOn: pgnDateToIso(t.UTCDate ?? t.Date),
        round: t.Round ?? round.roundName ?? null,
        board: t.Board ?? null,
        timeControl: t.TimeControl ?? null,
        variant: t.Variant ?? null,
        white: t.White ?? "",
        black: t.Black ?? "",
        whiteFideId: t.WhiteFideId ?? null,
        blackFideId: t.BlackFideId ?? null,
        whiteElo: t.WhiteElo ? Number.parseInt(t.WhiteElo, 10) : null,
        blackElo: t.BlackElo ? Number.parseInt(t.BlackElo, 10) : null,
        whiteTitle: t.WhiteTitle ?? null,
        blackTitle: t.BlackTitle ?? null,
        result: t.Result ?? null,
        eco: t.ECO ?? null,
        gameUrl: t.GameURL ?? t.Site ?? null,
        pgn: game.movetext || null,
      });

      if (!outcome.ok) {
        skipped[outcome.reason] += 1;
        continue;
      }
      // Fall back to the tournament's declared format when the per-game time
      // control could not be read.
      if (!outcome.game.format && tourFormat) outcome.game.format = tourFormat;
      prepared.push(outcome.game);
    }

    let stored = 0;
    if (!args.dryRun && prepared.length > 0) {
      await upsertPlayersFromGames(db, prepared);
      await recordUnmatched(
        db,
        prepared.flatMap((g) => [
          ...(g.whiteFideId ? [] : [{ rawName: g.whiteName, fideId: null }]),
          ...(g.blackFideId ? [] : [{ rawName: g.blackName, fideId: null }]),
        ]),
      );
      const rows = await db
        .insert(gamesTable)
        .values(prepared)
        .onConflictDoNothing({ target: gamesTable.externalKey })
        .returning({ id: gamesTable.id });
      stored = rows.length;
      inserted += stored;
    }

    if (!args.dryRun) {
      await db
        .insert(broadcastRounds)
        .values({
          roundId: round.roundId,
          tournamentId: round.tournamentId,
          tournamentName: round.tournamentName ?? null,
          roundName: round.roundName ?? null,
          startsAt: round.startsAt ? new Date(round.startsAt) : null,
          finished: true,
          fetchedAt: new Date(),
          gameCount: prepared.length,
        })
        .onConflictDoUpdate({
          target: broadcastRounds.roundId,
          set: {
            finished: true,
            fetchedAt: new Date(),
            gameCount: prepared.length,
          },
        });
    }

    console.log(
      `  ${round.tournamentName ?? round.tournamentId} / ${round.roundName ?? round.roundId}: ` +
        `${parsed.length} games, ${stored} new`,
    );
  };

  if (args.round) {
    await ingestRound({ roundId: args.round, tournamentId: "(direct)" });
  } else {
    // Which rounds have we already taken? A finished round never changes.
    const known = new Set(
      (
        await db
          .select({ roundId: broadcastRounds.roundId })
          .from(broadcastRounds)
          .where(eq(broadcastRounds.finished, true))
      ).map((r) => r.roundId),
    );

    for (let page = 1; page <= args.pages; page += 1) {
      const entries = await client.getNdjson<BroadcastListEntry>(
        `/api/broadcast?page=${page}`,
      );
      if (entries.length === 0) break;

      const todo = entries.flatMap((entry) =>
        entry.rounds
          .filter((round) => round.finished && !known.has(round.id))
          .map((round) => ({
            roundId: round.id,
            tournamentId: entry.tour.id,
            tournamentName: entry.tour.name,
            roundName: round.name,
            startsAt: round.startsAt ?? null,
            fideTc: entry.tour.info?.fideTC ?? null,
          })),
      );

      console.log(
        `page ${page}: ${entries.length} tournaments, ${todo.length} new finished rounds`,
      );
      for (const round of todo) await ingestRound(round);
    }
  }

  await db
    .update(ingestRuns)
    .set({
      finishedAt: new Date(),
      ok: true,
      gamesSeen: seen,
      gamesInserted: inserted,
      requests: client.requests,
      note: JSON.stringify({ args, skipped }),
    })
    .where(sql`${ingestRuns.id} = ${run.id}`);

  console.log("\n--- broadcast summary ---");
  console.log(`games seen     ${seen.toLocaleString()}`);
  console.log(`games stored   ${inserted.toLocaleString()}`);
  console.log(`api requests   ${client.requests}`);
  console.log(`skipped        ${JSON.stringify(skipped)}`);

  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
