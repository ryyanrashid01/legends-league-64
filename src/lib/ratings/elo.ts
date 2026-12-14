/**
 * Elo primitives.
 *
 * Everything in the Legends League and the performance tables is built from
 * one function: the expected score of a player rated `rating` against an
 * opponent rated `opponentRating`.
 */

/** Elo's logistic scale: 400 points is a factor of ten in odds. */
export const ELO_SCALE = 400;

/** ln(10) / 400 — the logistic growth rate, used for the error estimate. */
export const ELO_BETA = Math.LN10 / ELO_SCALE;

/**
 * Expected score, between 0 and 1.
 *
 *   E = 1 / (1 + 10^((Ro - Rp) / 400))
 *
 * Equal ratings give 0.5; a 400-point edge gives ~0.909.
 */
export function expectedScore(rating: number, opponentRating: number): number {
  return 1 / (1 + 10 ** ((opponentRating - rating) / ELO_SCALE));
}

/**
 * Inverse of expectedScore: the rating difference implied by a score rate.
 * Diverges at 0 and 1, which is exactly why raw performance ratings blow up
 * on a clean sweep — see performance.ts for the version that does not.
 */
export function ratingDifferenceFor(scoreRate: number): number {
  if (scoreRate <= 0 || scoreRate >= 1) {
    return scoreRate <= 0 ? -Infinity : Infinity;
  }
  return (ELO_SCALE * Math.log10(scoreRate / (1 - scoreRate)));
}

/** Points scored by the player with the white pieces, from a PGN result. */
export function scoreForWhite(result: "1-0" | "0-1" | "1/2-1/2"): number {
  if (result === "1-0") return 1;
  if (result === "0-1") return 0;
  return 0.5;
}

/** FIDE's own K-factors. Classical steps down as a player improves; the
 *  rapid and blitz pools use a flat 20 for everyone. */
export function fideKFactor(
  format: "classical" | "rapid" | "blitz",
  rating: number,
  gamesPlayed: number,
  age?: number,
): number {
  if (format !== "classical") return 20;
  if (gamesPlayed < 30) return 40;
  if (age !== undefined && age < 18 && rating < 2300) return 40;
  return rating >= 2400 ? 10 : 20;
}
