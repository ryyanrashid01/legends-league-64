import { ELO_BETA, expectedScore, ratingDifferenceFor } from "./elo";

/**
 * Performance rating: the level a player actually played at over a window,
 * measured against opponents' real FIDE ratings.
 *
 * The textbook formula — average opponent rating plus a bonus read off the
 * score percentage — is unusable for a live site. It is undefined on a clean
 * sweep (3/3 implies an infinite rating) and wildly unstable near the edges,
 * which is precisely where short samples live.
 *
 * So instead of inverting the score rate, we fit the rating by maximum
 * likelihood: find the R at which the sum of expected scores against this exact
 * set of opponents equals the score actually made. That handles unequal
 * opposition natively, since each game contributes its own expectation rather
 * than being flattened into an average.
 *
 * To that we add a small number of imaginary drawn games against the player's
 * own rating — a prior. It does two things: it makes a sweep finite, and it
 * pulls short samples toward the player's established level in proportion to
 * how little evidence there is. This is shrinkage, the same idea behind IMDb's
 * weighted average and actuarial credibility theory.
 *
 * The fit also yields a standard error, and that is what solves the problem the
 * league cannot: ten dazzling games produce a wide interval, sixty solid ones a
 * narrow one. Ranking on `ratingLower`, the bottom of the interval, sorts a
 * small sample below a large one of the same estimate automatically — no
 * arbitrary threshold doing the work. A minimum-games gate still sits on top of
 * that, because readers need a clean "who is ranked" answer, but the gate is a
 * display rule and the statistics remain honest either side of it.
 */

export interface PerformanceGame {
  opponentRating: number;
  /** 1 for a win, 0.5 for a draw, 0 for a loss. */
  score: number;
}

export interface PerformanceOptions {
  /**
   * The player's own rating at the start of the window. The prior is centred
   * here, so a player with few games is assumed to be roughly themselves.
   */
  priorRating: number;
  /**
   * Imaginary drawn games against `priorRating`. Higher means more shrinkage.
   * 3 is gentle: it barely moves a 40-game season but keeps a 2/2 finite.
   */
  priorWeight?: number;
  /** z for the reported interval. 1.96 is a 95% interval; 1.0 is ~68%. */
  z?: number;
}

export interface PerformanceResult {
  games: number;
  score: number;
  opponentAverage: number;
  /** Classic opponent-average + dp. Infinite on a sweep. Kept for comparison. */
  ratingRaw: number;
  /** The fitted, shrunk rating. Always finite. */
  rating: number;
  standardError: number;
  ratingLower: number;
  ratingUpper: number;
}

const DEFAULT_PRIOR_WEIGHT = 3;
const DEFAULT_Z = 1.96;

/** Search bounds. Chess ratings have never come close to either. */
const MIN_RATING = 0;
const MAX_RATING = 4000;

/**
 * Total expected score at rating `r`, including the prior's pseudo-games.
 * Strictly increasing in r, which is what lets us bisect.
 */
function totalExpected(
  r: number,
  games: readonly PerformanceGame[],
  priorRating: number,
  priorWeight: number,
): number {
  let sum = priorWeight * expectedScore(r, priorRating);
  for (const game of games) sum += expectedScore(r, game.opponentRating);
  return sum;
}

export function performanceRating(
  games: readonly PerformanceGame[],
  options: PerformanceOptions,
): PerformanceResult {
  const priorWeight = options.priorWeight ?? DEFAULT_PRIOR_WEIGHT;
  const z = options.z ?? DEFAULT_Z;
  const { priorRating } = options;

  if (games.length === 0) {
    return {
      games: 0,
      score: 0,
      opponentAverage: 0,
      ratingRaw: Number.NaN,
      rating: priorRating,
      standardError: Number.POSITIVE_INFINITY,
      ratingLower: MIN_RATING,
      ratingUpper: MAX_RATING,
    };
  }

  const score = games.reduce((a, g) => a + g.score, 0);
  const opponentAverage =
    games.reduce((a, g) => a + g.opponentRating, 0) / games.length;

  // The classic formula, for the comparison column only.
  const ratingRaw = opponentAverage + ratingDifferenceFor(score / games.length);

  // Target includes the prior's half-points: priorWeight imaginary draws.
  const target = score + priorWeight * 0.5;

  // Bisection. totalExpected is monotonic, so 60 halvings of a 4000-point
  // bracket lands well inside floating-point noise.
  let lo = MIN_RATING;
  let hi = MAX_RATING;
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2;
    if (totalExpected(mid, games, priorRating, priorWeight) < target) lo = mid;
    else hi = mid;
  }
  const rating = (lo + hi) / 2;

  // Fisher information for the logistic model: I = beta^2 * sum p(1 - p).
  // The prior contributes its own information, which is why a zero-game
  // player is not reported with infinite confidence at their own rating.
  let information = 0;
  const pPrior = expectedScore(rating, priorRating);
  information += priorWeight * pPrior * (1 - pPrior);
  for (const game of games) {
    const p = expectedScore(rating, game.opponentRating);
    information += p * (1 - p);
  }
  const standardError =
    information > 0
      ? 1 / (ELO_BETA * Math.sqrt(information))
      : Number.POSITIVE_INFINITY;

  return {
    games: games.length,
    score,
    opponentAverage,
    ratingRaw,
    rating,
    standardError,
    ratingLower: rating - z * standardError,
    ratingUpper: rating + z * standardError,
  };
}

/**
 * Whether a player has enough games to be ranked in the performance table.
 * Unqualified players are still computed and still shown — de-emphasised, in
 * the same visual register as a member who has dropped below the threshold —
 * they are simply not given a rank.
 */
export function isQualified(games: number, minimumGames: number): boolean {
  return games >= minimumGames;
}
