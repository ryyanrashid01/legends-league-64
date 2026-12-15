import type { formatEnum } from "@/db/schema";

export type Format = (typeof formatEnum.enumValues)[number];

/**
 * Lichess broadcast data reports a FIDE id as a profile URL
 * ("https://ratings.fide.com/profile/1503014") rather than a bare number.
 * Accepts either, returns the digits, or null when there is nothing to find.
 */
export function extractFideId(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const match = trimmed.match(/(\d{4,})\s*$/);
  return match ? match[1] : null;
}

/**
 * Broadcast `TimeControl` is free text typed by whoever set the relay up, not
 * the PGN standard. A single month of real data contains:
 *
 *   90+30                      minutes + seconds  (by far the most common)
 *   3+2, 10+5, 15+10           minutes + seconds
 *   1800+3, 5400+30, 600+5     seconds + seconds  (true PGN form)
 *   40/5400+30:900+30          PGN multi-period, seconds
 *   90'+30'', 45m+10s, 90 + 30 punctuated variants
 *   "90 minutes for the first 40 moves, followed by 30 minutes..."  prose, several languages
 *
 * Reading "90+30" as 90 seconds files a classical game as blitz, which is how
 * this parser first misclassified the majority of a month's games. The
 * disambiguation that works: an increment is always seconds, and a base under
 * `MINUTES_CUTOFF` is minutes, because no over-the-board event gives players
 * under three and a half minutes while plenty give them ninety.
 */

/** At or above this, a base figure is unambiguously seconds: 1800, 5400, 600. */
const SECONDS_CUTOFF = 200;

/**
 * Below SECONDS_CUTOFF the base is normally minutes — but not always, and the
 * tell is the increment.
 *
 * Lichess relays online speed events as well as over-the-board ones, and those
 * write their controls in seconds: "60+1" is one-minute bullet, "180+1" is
 * three-minute blitz. Read as minutes they become a sixty-hour and a
 * three-hour game, which is how a Speed Chess Championship match ended up
 * scoring in the 2023 classical league — forty-one games at 19 wins, 4 draws
 * and 18 losses, a profile no elite classical season has ever had.
 *
 * What separates them is that a one- or two-second increment on a game of half
 * an hour or more is not a control anyone plays. So when the minutes reading
 * would give a long game with a negligible increment, the base is seconds.
 *
 * The residual ambiguity is "60+0" and "120+0", which could be a one- or
 * two-minute bullet game or an old-style over-the-board control with no
 * increment. Those are read as seconds, because modern over-the-board chess
 * always carries an increment. A bare "90", with no increment written at all,
 * has no such signal and stays ninety minutes.
 */
const LONG_GAME_MINUTES = 30;
const NEGLIGIBLE_INCREMENT = 2;

/** Thinking time in seconds, by FIDE's convention of base plus sixty increments. */
export function timeControlSeconds(
  timeControl: string | null | undefined,
): number | null {
  if (!timeControl) return null;
  const raw = timeControl.trim().toLowerCase();
  if (raw === "" || raw === "-" || raw === "?") return null;

  // True PGN form: "moves/seconds" periods, where every figure is seconds.
  if (/^\s*\d+\s*\/\s*\d+/.test(raw)) {
    let base = 0;
    let increment = 0;
    let sawPeriod = false;
    for (const period of raw.split(":")) {
      const body = period.includes("/")
        ? period.slice(period.indexOf("/") + 1)
        : period;
      const [baseText, incrementText] = body.split("+");
      const periodBase = Number.parseInt(baseText ?? "", 10);
      if (!Number.isFinite(periodBase)) continue;
      base += periodBase;
      sawPeriod = true;
      const periodIncrement = Number.parseInt(incrementText ?? "", 10);
      if (Number.isFinite(periodIncrement)) increment = periodIncrement;
    }
    return sawPeriod ? base + 60 * increment : null;
  }

  // Prose, in any language: take the first "N min" as the base and the first
  // "N sec" as the increment. Catches both the English and the Nordic spellings
  // present in the data ("minutes", "min", "minuter", "sek", "sekunder").
  const proseMinutes = raw.match(/(\d{1,3})\s*(?:minute|minutt|minut|min\b|m\b|')/);
  const proseSeconds = raw.match(/(\d{1,3})\s*(?:second|sekund|sek\b|sec\b|s\b|'')/);
  if (proseMinutes) {
    const base = Number.parseInt(proseMinutes[1], 10) * 60;
    const increment = proseSeconds ? Number.parseInt(proseSeconds[1], 10) : 0;
    return base + 60 * increment;
  }

  // Bare "A+B" or "A", with the minutes-or-seconds heuristic on A.
  const pair = raw.match(/^\s*(\d{1,5})\s*(?:\+\s*(\d{1,3}))?\s*$/);
  if (pair) {
    const rawBase = Number.parseInt(pair[1], 10);
    const hasIncrement = pair[2] !== undefined;
    const increment = hasIncrement ? Number.parseInt(pair[2], 10) : 0;

    // The negligible-increment test needs an increment to look at. A bare
    // number carries no such signal, so "90" is ninety minutes.
    const baseIsSeconds =
      rawBase >= SECONDS_CUTOFF ||
      (hasIncrement &&
        rawBase >= LONG_GAME_MINUTES &&
        increment <= NEGLIGIBLE_INCREMENT);

    const base = baseIsSeconds ? rawBase : rawBase * 60;
    return base + 60 * increment;
  }

  return null;
}

/**
 * FIDE keeps three rating pools and we never mix them, so every game has to be
 * sorted into one. The thresholds are FIDE's: 60 minutes or more of thinking
 * time is classical, over 10 and under 60 is rapid, 10 or less is blitz.
 *
 * Returns null when the time control cannot be read at all. Those games are
 * still stored, with their raw time control, so they can be classified later by
 * an event-level rule rather than thrown away at ingest.
 */
export function classifyFormat(
  timeControl: string | null | undefined,
): Format | null {
  const seconds = timeControlSeconds(timeControl);
  if (seconds === null) return null;
  if (seconds >= 3600) return "classical";
  if (seconds > 600) return "rapid";
  return "blitz";
}

/**
 * Normalise a player name for search and for the reconciliation queue. Strips
 * accents and punctuation and lowercases, so "Ding, Liren", "Ding Liren" and
 * "Dĭng Lìrén" collapse to one key. Used for *display grouping only* — games
 * are joined to players on FIDE id, never on this.
 */
export function normaliseName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z\s]/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/**
 * Deterministic dedupe key, so the backfill and the live broadcast fetcher can
 * both insert the same game without duplicating it.
 *
 * Lichess gives every broadcast game a stable URL, which is the best key
 * available. Where there is none, fall back to the facts that identify a game:
 * event, date, colours and result.
 */
export function buildGameKey(game: {
  gameUrl?: string | null;
  event?: string | null;
  playedOn?: string | null;
  white: string;
  black: string;
  result: string;
  board?: string | number | null;
}): string {
  if (game.gameUrl) {
    const url = game.gameUrl.trim();
    if (url !== "") return `url:${url}`;
  }
  const parts = [
    game.event ?? "",
    game.playedOn ?? "",
    normaliseName(game.white),
    normaliseName(game.black),
    game.result,
    game.board == null ? "" : String(game.board),
  ];
  return `fact:${parts.join("|")}`;
}

/**
 * Each player's highest clock reading, which is the best available estimate of
 * what they started with.
 *
 * `%clk` is recorded *after* a move, so the first reading already excludes the
 * time spent on move one — and a grandmaster who thinks five minutes over his
 * first move in a two-hour game leaves a five-minute hole. Taking the maximum
 * over the whole game instead of the first reading survives that. Readings
 * alternate White, Black, White, Black, so parity says whose each one is.
 */
export function startingClocks(movetext: string | null | undefined): {
  white: number | null;
  black: number | null;
} {
  if (!movetext) return { white: null, black: null };

  let white: number | null = null;
  let black: number | null = null;
  let index = 0;

  const pattern = /\[%clk\s+(\d+):(\d{2}):(\d{2})(?:\.\d+)?\]/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(movetext)) !== null) {
    const seconds =
      Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
    if (index % 2 === 0) white = Math.max(white ?? 0, seconds);
    else black = Math.max(black ?? 0, seconds);
    index += 1;
  }

  return { white, black };
}

/** Absolute floor, so a second or two of noise never counts. */
const CLOCK_TOLERANCE = 45;
/**
 * And a relative one. The gap that matters is proportional: an Armageddon is
 * 10:00 against 7:00, a 30% difference, while the gap a long think opens in a
 * two-hour game is a few per cent of it.
 */
const CLOCK_TOLERANCE_RATIO = 0.1;

/**
 * Whether a game is an Armageddon, decided by its own clocks.
 *
 * In standard chess both players begin with the same time; an Armageddon gives
 * White more and Black draw odds, so the starting clocks differ — 10:00 against
 * 7:00 at Norway Chess. That inequality is definitional, which makes it the one
 * reliable test available.
 *
 * Nothing else works. The round may be named "Round 2 | Armageddon", but that
 * is reading meaning out of a label, and the game's own TimeControl tag is
 * worse than useless: at Norway Chess 2026 the organiser copied the classical
 * "40/7200:0+10" onto nine of the ten Armageddon rounds. The clocks are a
 * recording of what happened rather than a description of what was intended.
 *
 * Armageddons are not FIDE-rated in any pool, so a game identified here is
 * excluded from every league — the same treatment Chess960 gets.
 */
export function isArmageddon(movetext: string | null | undefined): boolean {
  const { white, black } = startingClocks(movetext);
  if (white === null || black === null) return false;

  const gap = Math.abs(white - black);
  const larger = Math.max(white, black);
  return (
    gap > CLOCK_TOLERANCE && gap > larger * CLOCK_TOLERANCE_RATIO
  );
}

/**
 * Whether a game was never actually played.
 *
 * A forfeit — one player not appearing — is recorded with a result and no
 * moves at all: the movetext is the bare result token. FIDE does not rate
 * such a game, so neither should the ledger. Scored as an ordinary loss it
 * costs a player real points for an absence, and it also pulls the ledger away
 * from the rating lists the standings are built on.
 *
 * Losing on time is a different thing: moves were played, and it is rated.
 * That is why this tests for the absence of moves rather than reading a
 * Termination tag, which conflates the two.
 *
 * A game with no movetext at all cannot be judged — the historical backfill
 * omits it to keep the download small — so those are left alone.
 */
export function isUnplayed(movetext: string | null | undefined): boolean {
  if (movetext === null || movetext === undefined) return false;
  const withoutResult = movetext
    .replace(/1-0|0-1|1\/2-1\/2|\*/g, " ")
    .trim();
  return withoutResult === "";
}

/**
 * Detect a non-standard variant from the event name.
 *
 * Broadcast PGN usually carries `Variant "Standard"` even for Chess960 events,
 * so the tag cannot be trusted on its own: 135 Freestyle and Fischer Random
 * games were scoring in the classical league, which was the whole of Carlsen's
 * 2025 classical season. The event name is the reliable signal.
 *
 * The variant is stored rather than used to discard the game, so a Fischer
 * Random league can be built on it later without re-ingesting anything.
 *
 * `\b960\b` deliberately does not match "1960", which appears in player names.
 */
export function detectVariant(
  event: string | null | undefined,
): "chess960" | null {
  if (!event) return null;
  const value = event.toLowerCase();
  if (/freestyle|fischer\s*random|chess\s*960|\b960\b/.test(value)) {
    return "chess960";
  }
  return null;
}

/**
 * Reject dates outside the plausible range for a broadcast game. Real data
 * contains values like "0012-10-12" from mistyped PGN, and a date centuries out
 * silently poisons every season window it lands in.
 */
export function isPlausibleGameDate(iso: string | null): boolean {
  if (!iso) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const year = Number.parseInt(iso.slice(0, 4), 10);
  const nextYear = new Date().getUTCFullYear() + 1;
  return year >= 1990 && year <= nextYear;
}

/** PGN results we accept. Anything else (a forfeit written as "*") is dropped. */
export function normaliseResult(
  result: string | null | undefined,
): "1-0" | "0-1" | "1/2-1/2" | null {
  if (!result) return null;
  const trimmed = result.trim();
  if (trimmed === "1-0" || trimmed === "0-1") return trimmed;
  if (trimmed === "1/2-1/2" || trimmed === "½-½") return "1/2-1/2";
  return null;
}

/**
 * Reduce an event name to the form the watchlist is keyed on: lowercase, with
 * years and group suffixes stripped, so "Tata Steel Masters 2024" and "Tata
 * Steel Chess Masters 2026" collapse toward one another.
 */
export function eventPattern(event: string | null | undefined): string {
  if (!event) return "";
  return event
    .toLowerCase()
    .replace(/\s*(19|20)\d{2}([/-]\d{2})?\s*/g, " ")
    .replace(/\s*\|.*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Whether a broadcast is one the watchlist cares about. Matched loosely in
 * both directions, because organisers rename events slightly year to year
 * ("Tata Steel Masters" / "Tata Steel Chess Masters").
 */
export function matchesWatchlist(
  event: string | null | undefined,
  patterns: readonly string[],
): boolean {
  const name = eventPattern(event);
  if (name === "") return false;
  return patterns.some(
    (pattern) =>
      pattern.length >= 4 &&
      (name.includes(pattern) || pattern.includes(name)),
  );
}
