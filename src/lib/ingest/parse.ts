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

/** Below this, a base figure is read as minutes; at or above it, as seconds. */
const MINUTES_CUTOFF = 200;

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
    const base = rawBase < MINUTES_CUTOFF ? rawBase * 60 : rawBase;
    const increment = pair[2] ? Number.parseInt(pair[2], 10) : 0;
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
