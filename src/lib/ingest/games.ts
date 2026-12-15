import { sql } from "drizzle-orm";
import {
  buildGameKey,
  classifyFormat,
  extractFideId,
  detectVariant,
  isArmageddon,
  isUnplayed,
  isPlausibleGameDate,
  normaliseName,
  normaliseResult,
  type Format,
} from "./parse";
import { games, players, unmatchedPlayers } from "@/db/schema";

/** A game as it arrives from any source, before it is resolved and stored. */
export interface RawGame {
  source: "hf_backfill" | "lichess_broadcast";
  sourceRef?: string | null;
  event?: string | null;
  site?: string | null;
  playedOn?: string | null;
  round?: string | null;
  board?: string | number | null;
  timeControl?: string | null;
  variant?: string | null;
  /** A structural classification from the source, e.g. Lichess's fideTC. */
  formatHint?: Format | null;
  /** Names the field the hint came from, for the audit trail. */
  formatHintSource?: string | null;
  white: string;
  black: string;
  whiteFideId?: string | null;
  blackFideId?: string | null;
  whiteElo?: number | null;
  blackElo?: number | null;
  whiteTitle?: string | null;
  blackTitle?: string | null;
  result?: string | null;
  eco?: string | null;
  gameUrl?: string | null;
  pgn?: string | null;
}

export interface PreparedGame {
  externalKey: string;
  source: RawGame["source"];
  sourceRef: string | null;
  event: string | null;
  site: string | null;
  playedOn: string | null;
  round: string | null;
  /** Null when no structural field determined it. Such games never score. */
  format: Format | null;
  formatSource: string | null;
  /** True when no moves were played: a forfeit, which FIDE does not rate. */
  unplayed: boolean;
  timeControl: string | null;
  variant: string | null;
  whiteName: string;
  blackName: string;
  whiteFideId: string | null;
  blackFideId: string | null;
  whiteElo: number | null;
  blackElo: number | null;
  whiteTitle: string | null;
  blackTitle: string | null;
  result: "1-0" | "0-1" | "1/2-1/2";
  eco: string | null;
  pgn: string | null;
}

export type SkipReason =
  | "non_standard_variant"
  | "no_result"
  | "missing_player";

export type PrepareOutcome =
  | { ok: true; game: PreparedGame }
  | { ok: false; reason: SkipReason };

/**
 * Turn a raw source row into something storable, or say why not. Every drop is
 * named rather than silent, so the ingest run can report what it threw away.
 */
export function prepareGame(raw: RawGame): PrepareOutcome {
  // Fischer Random and the rest get their own leagues later; not now.
  // An explicit non-standard Variant tag is decisive. Where the tag says
  // "Standard" but the event is a Freestyle or 960 one, detectVariant catches
  // it below and the game is stored with its variant rather than discarded.
  if (raw.variant && raw.variant.toLowerCase() !== "standard") {
    return { ok: false, reason: "non_standard_variant" };
  }

  // Format is determined structurally or not at all. The game's own
  // TimeControl first; failing that, whatever structural hint the caller has
  // (the broadcast API's per-tournament fideTC). An event name is never
  // consulted: it cannot distinguish a classical game from the Armageddon
  // played straight after it in the same event.
  const fromTimeControl = classifyFormat(raw.timeControl);
  const format = fromTimeControl ?? raw.formatHint ?? null;
  const formatSource = fromTimeControl
    ? "time_control"
    : raw.formatHint
      ? raw.formatHintSource ?? "fide_tc"
      : null;

  const result = normaliseResult(raw.result);
  if (!result) return { ok: false, reason: "no_result" };

  if (!raw.white?.trim() || !raw.black?.trim()) {
    return { ok: false, reason: "missing_player" };
  }

  return {
    ok: true,
    game: {
      externalKey: buildGameKey({
        gameUrl: raw.gameUrl,
        event: raw.event,
        playedOn: raw.playedOn,
        white: raw.white,
        black: raw.black,
        result,
        board: raw.board,
      }),
      source: raw.source,
      sourceRef: raw.sourceRef ?? null,
      event: raw.event ?? null,
      site: raw.site ?? null,
      playedOn: isPlausibleGameDate(raw.playedOn ?? null)
        ? (raw.playedOn as string)
        : null,
      round: raw.round ?? null,
      format,
      formatSource,
      timeControl: raw.timeControl ?? null,
      // Armageddon first: it is decided by the game's own clocks, which is
      // the only signal that survives an organiser copying the wrong time
      // control onto the round.
      unplayed: isUnplayed(raw.pgn),
      variant: isArmageddon(raw.pgn)
        ? "armageddon"
        : detectVariant(raw.event),
      whiteName: raw.white.trim(),
      blackName: raw.black.trim(),
      whiteFideId: extractFideId(raw.whiteFideId),
      blackFideId: extractFideId(raw.blackFideId),
      whiteElo: raw.whiteElo ?? null,
      blackElo: raw.blackElo ?? null,
      whiteTitle: raw.whiteTitle ?? null,
      blackTitle: raw.blackTitle ?? null,
      result,
      eco: raw.eco ?? null,
      pgn: raw.pgn ?? null,
    },
  };
}

/**
 * Create the players a batch of games refers to, keyed on FIDE id. Names and
 * titles are refreshed on conflict because broadcast data is often more current
 * than our last FIDE list pull; nothing else is overwritten.
 */
export async function upsertPlayersFromGames(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  batch: readonly PreparedGame[],
): Promise<number> {
  const byFideId = new Map<string, { name: string; title: string | null }>();

  for (const game of batch) {
    if (game.whiteFideId) {
      byFideId.set(game.whiteFideId, {
        name: game.whiteName,
        title: game.whiteTitle,
      });
    }
    if (game.blackFideId) {
      byFideId.set(game.blackFideId, {
        name: game.blackName,
        title: game.blackTitle,
      });
    }
  }
  if (byFideId.size === 0) return 0;

  const rows = [...byFideId.entries()].map(([fideId, info]) => ({
    fideId,
    name: info.name,
    nameKey: normaliseName(info.name),
    title: info.title,
  }));

  await db
    .insert(players)
    .values(rows)
    .onConflictDoUpdate({
      target: players.fideId,
      set: {
        name: sql`excluded.name`,
        nameKey: sql`excluded.name_key`,
        title: sql`coalesce(excluded.title, ${players.title})`,
        updatedAt: sql`now()`,
      },
    });

  return rows.length;
}

/**
 * Record a name we could not resolve to a player, for later reconciliation.
 * Deliberately not fuzzy-matched: a wrong join corrupts a player's whole season
 * and is far harder to notice than a missing one.
 */
export async function recordUnmatched(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  entries: readonly { rawName: string; fideId: string | null }[],
): Promise<void> {
  if (entries.length === 0) return;
  await db
    .insert(unmatchedPlayers)
    .values(entries.map((e) => ({ rawName: e.rawName, fideId: e.fideId })))
    .onConflictDoUpdate({
      target: [unmatchedPlayers.rawName, unmatchedPlayers.fideId],
      set: { occurrences: sql`${unmatchedPlayers.occurrences} + 1` },
    });
}

export { games };
