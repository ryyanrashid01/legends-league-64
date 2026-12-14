import { expectedScore } from "./elo";

/**
 * The Legends League.
 *
 * Every member's score opens at the season's `startingPoints` (2700) and moves
 * by `k * (score - expected)` per game. The expectation is taken from the
 * member's *real* FIDE rating against the opponent's *real* rating — never from
 * their league score.
 *
 * That choice is what the table means. Holding a player to their own real
 * rating gives every member the same bar: zero. Carlsen at 2830 facing a 2700
 * must score 0.67 to stand still; a player at exactly 2700 must score 0.50. So
 * the table answers "who most exceeded what they were supposed to do", which is
 * the only reading under which resetting everyone to 2700 means anything.
 *
 * Feeding the league score back into the expectation instead would make this a
 * self-contained Elo that converges on the level a player actually played at —
 * a good measurement, but the same one the performance table already makes, and
 * it would leave early-season position ranking players by how underrated their
 * starting point was.
 *
 * Two consequences worth knowing:
 *
 *  - It does not damp. A lead does not decay on its own, so the season is a
 *    race rather than a convergence.
 *  - K scales every player's total by the same constant, so it cannot change
 *    the ordering. It is a readability choice, not a competitive one.
 *
 * Because the total is a counting stat, a small sample produces a small total:
 * a player with five games cannot reach the top on a lucky run. That is why the
 * league needs no minimum-games gate, while the performance table does.
 */

export interface LegendsGameInput {
  /** The member's real FIDE rating in the period the game was played. */
  memberRating: number;
  /** The opponent's real FIDE rating. Members and non-members alike. */
  opponentRating: number;
  /** 1 for a win, 0.5 for a draw, 0 for a loss. */
  score: number;
  k: number;
}

export interface LegendsGameOutput {
  expected: number;
  points: number;
}

/** Points from one game: k * (score - expected). */
export function legendsPoints(input: LegendsGameInput): LegendsGameOutput {
  const expected = expectedScore(input.memberRating, input.opponentRating);
  return { expected, points: input.k * (input.score - expected) };
}

export interface LegendsStanding {
  points: number;
  pointsPerGame: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

/**
 * Fold a member's scoring games into a standing. `startingPoints` is added at
 * the end so the displayed figure reads as a scoreboard (2700 ± movement)
 * while the internal arithmetic stays centred on zero.
 */
export function foldStanding(
  games: readonly LegendsGameInput[],
  startingPoints = 2700,
): LegendsStanding {
  let net = 0;
  let wins = 0;
  let draws = 0;
  let losses = 0;

  for (const game of games) {
    net += legendsPoints(game).points;
    if (game.score === 1) wins += 1;
    else if (game.score === 0) losses += 1;
    else draws += 1;
  }

  return {
    points: startingPoints + net,
    pointsPerGame: games.length === 0 ? 0 : net / games.length,
    games: games.length,
    wins,
    draws,
    losses,
  };
}
