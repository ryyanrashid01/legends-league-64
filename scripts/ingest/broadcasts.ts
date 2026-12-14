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
import {
  broadcastRounds,
  games as gamesTable,
  ingestRuns,
  watchedEvents,
} from "@/db/schema";
import {
  LichessClient,
  formatFromFideTc,
  type BroadcastListEntry,
  type BroadcastRound,
  type BroadcastSearchPage,
  type BroadcastTopResponse,
} from "@/lib/ingest/lichess";
import { parsePgn, pgnDateToIso } from "@/lib/ingest/pgn";
import { matchesWatchlist } from "@/lib/ingest/parse";
import {
  prepareGame,
  recordUnmatched,
  upsertPlayersFromGames,
  type PreparedGame,
  type SkipReason,
} from "@/lib/ingest/games";

/**
 * How deep a single query is followed. A common surname can return pages
 * reaching back to 2020; the date cutoff normally stops it long before this.
 */
const MAX_SEARCH_PAGES = 12;

interface Args {
  pages: number;
  round?: string;
  dryRun: boolean;
  /**
   * Stop paging once a whole page of tournaments starts before this date.
   * The list runs newest first, so this is how a crawl is bounded to one
   * season instead of walking the entire archive.
   */
  since?: string;
  /** Only take tournaments at or above this Lichess tier, when set. */
  minTier?: number;
  /**
   * Fetch only events on the curated watchlist. Lichess carries thousands of
   * youth and amateur broadcasts for every elite one, so without this a
   * season's crawl spends hours on chess nobody here is tracking.
   */
  watchlist: boolean;
  /**
   * Look each watched event up by name through the search endpoint, rather
   * than walking a list. This is the only way to reach a past season, and it
   * is also far cheaper: one request per tracked event instead of thousands of
   * pages of chess nobody here follows.
   */
  search: boolean;
  /**
   * Discover events by searching for the tracked players' names instead of
   * for event names.
   *
   * This is the better question. An event watchlist asks "which tournaments do
   * I think matter", and gets the answer wrong whenever an organiser renames
   * something — the 2026 World Championship was missed because no query for an
   * event name found it, while a search for "sindarov" returned it first. The
   * player list comes from the FIDE rating lists, so it needs no guessing.
   */
  byPlayer: boolean;
  /** Upper date bound, to pin a crawl to one season. */
  until?: string;
}

function parseArgs(argv: readonly string[]): Args {
  const args: Args = { pages: 10, dryRun: false, watchlist: false, search: false, byPlayer: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--dry-run") args.dryRun = true;
    else if (argv[i] === "--watchlist") args.watchlist = true;
    else if (argv[i] === "--search") args.search = true;
    else if (argv[i] === "--by-player") args.byPlayer = true;
    else if (argv[i] === "--until") args.until = argv[(i += 1)];
    else if (argv[i] === "--pages") args.pages = Number(argv[(i += 1)]);
    else if (argv[i] === "--round") args.round = argv[(i += 1)];
    else if (argv[i] === "--since") args.since = argv[(i += 1)];
    else if (argv[i] === "--min-tier") args.minTier = Number(argv[(i += 1)]);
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

  const patterns = args.watchlist || args.search || args.byPlayer
    ? (
        await db
          .select({ pattern: watchedEvents.pattern })
          .from(watchedEvents)
          .where(eq(watchedEvents.active, true))
      ).map((r) => r.pattern)
    : [];
  if (args.watchlist) {
    console.log(`watchlist: ${patterns.length} events`);
  }

  let seen = 0;
  let inserted = 0;
  let skippedTours = 0;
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
        // Lichess's own per-tournament classification. Structural, and the
        // only fallback allowed when a game carries no TimeControl.
        formatHint: tourFormat,
        formatHintSource: "fide_tc",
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
  } else if (args.search || args.byPlayer) {
    // --by-player is a search, not a list walk: it asks the search endpoint
    // for each tracked player by name. Falling through to the paging branch
    // crawled every broadcast on the site instead, which is slow and still
    // misses events.
    const known = new Set(
      (
        await db
          .select({ roundId: broadcastRounds.roundId })
          .from(broadcastRounds)
          .where(eq(broadcastRounds.finished, true))
      ).map((r) => r.roundId),
    );

    const from = args.since ? Date.parse(args.since) : 0;
    const to = args.until ? Date.parse(args.until) : Number.MAX_SAFE_INTEGER;
    const minTier = args.minTier ?? 4;
    const seenTours = new Set<string>();

    // Searching by player name finds every event they appeared in, however
    // the organiser chose to name it.
    const queries = args.byPlayer
      ? (
          await db.execute(sql`
            select distinct split_part(p.name, ',', 1) as q
            from players p
            join player_ratings r on r.player_id = p.id
            where r.rating >= 2700
              and r.period = (select max(period) from player_ratings)
            order by 1
          `)
        ).rows.map((r: Record<string, unknown>) => String(r.q))
      : patterns;

    if (args.byPlayer) console.log(`${queries.length} tracked players`);

    for (const [i, pattern] of queries.entries()) {
      // The search endpoint paginates, 24 tournaments to a page, roughly
      // newest first. Reading only the first page silently caps every query at
      // 24 tournaments across all time — which is how Giri's Total Chess
      // Championship went missing while the event sat in the results.
      let searchPage: number | null = 1;
      let found = 0;
      // Logged on entry, not on completion: a query that turns up a team event
      // can spend many minutes fetching its rounds, and silence that long
      // looks like a hang.
      console.log(`[${i + 1}/${queries.length}] ${pattern}`);

      while (searchPage !== null && searchPage <= MAX_SEARCH_PAGES) {
        const page: BroadcastSearchPage = await client.getJson(
          `/api/broadcast/search?q=${encodeURIComponent(pattern)}&page=${searchPage}`,
        );
        const results = page.currentPageResults ?? [];
        if (results.length === 0) break;

        const hits = results.filter((entry) => {
          const tour = entry.tour;
          if (seenTours.has(tour.id)) return false;
          if ((tour.tier ?? 0) < minTier) return false;
          const when = tour.dates?.[0] ?? 0;
          return when >= from && when <= to;
        });

        for (const entry of hits) {
          seenTours.add(entry.tour.id);
          found += 1;
          const detail = await client.getJson<{ rounds?: BroadcastRound[] }>(
            `/api/broadcast/${entry.tour.id}`,
          );
          const fideTc = entry.tour.info?.fideTC ?? null;

          for (const round of detail.rounds ?? []) {
            if (!round.finished || known.has(round.id)) continue;
            known.add(round.id);
            await ingestRound({
              roundId: round.id,
              tournamentId: entry.tour.id,
              tournamentName: entry.tour.name,
              roundName: round.name,
              startsAt: round.startsAt ?? null,
              fideTc,
            });
          }
        }

        // Results run roughly newest first, so once a whole page predates the
        // window there is nothing left to find for this query.
        const newest = Math.max(0, ...results.map((e) => e.tour.dates?.[0] ?? 0));
        if (newest > 0 && newest < from) break;

        searchPage = page.nextPage ?? null;
      }

      if (found > 0) console.log(`  (${found} tournaments)`);
    }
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
      // The time-ordered archive. Page 1 is the most recent couple of months
      // and each page steps further back, which is what a season crawl needs.
      const top = await client.getJson<BroadcastTopResponse>(
        `/api/broadcast/top?page=${page}`,
      );
      const entries: BroadcastListEntry[] = [
        ...(page === 1 ? (top.active ?? []) : []),
        ...(top.past?.currentPageResults ?? []),
      ];
      if (entries.length === 0) break;

      // The archive runs newest first. Once a whole page predates the cutoff,
      // everything after it does too.
      if (args.since) {
        const cutoff = Date.parse(args.since);
        const newest = Math.max(
          0,
          ...entries.map((e) => e.tour.dates?.[0] ?? 0),
        );
        if (newest > 0 && newest < cutoff) {
          console.log(`page ${page}: all older than ${args.since} — stopping`);
          break;
        }
      }

      // Filter on the tournament before fetching anything about it. The whole
      // point of the watchlist is that a round is never fetched for an event
      // nobody here is tracking.
      const wanted = entries
        .filter(
          (entry) =>
            args.minTier === undefined || (entry.tour.tier ?? 0) >= args.minTier,
        )
        .filter((entry) => {
          if (!args.watchlist) return true;
          const keep = matchesWatchlist(entry.tour.name, patterns);
          if (!keep) skippedTours += 1;
          return keep;
        })
        .filter((entry) =>
          args.since
            ? (entry.tour.dates?.[0] ?? Number.MAX_SAFE_INTEGER) >=
              Date.parse(args.since)
            : true,
        );

      const todo: {
        roundId: string;
        tournamentId: string;
        tournamentName: string;
        roundName: string;
        startsAt: number | null;
        fideTc: string | null;
      }[] = [];

      for (const entry of wanted) {
        // The archive lists tournaments without their rounds, so ask for them.
        const rounds =
          entry.rounds ??
          (
            await client.getJson<{ rounds?: BroadcastRound[] }>(
              `/api/broadcast/${entry.tour.id}`,
            )
          ).rounds ??
          [];

        for (const round of rounds) {
          if (!round.finished || known.has(round.id)) continue;
          todo.push({
            roundId: round.id,
            tournamentId: entry.tour.id,
            tournamentName: entry.tour.name,
            roundName: round.name,
            startsAt: round.startsAt ?? null,
            fideTc: entry.tour.info?.fideTC ?? null,
          });
        }
      }

      console.log(
        `page ${page}: ${entries.length} tournaments, ${wanted.length} watched, ${todo.length} new rounds` +
          (args.watchlist ? ` (${skippedTours} off-watchlist so far)` : ""),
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
  if (args.watchlist) {
    console.log(`off-watchlist  ${skippedTours} tournaments`);
  }

  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
