import { describe, expect, it } from "vitest";
import { expectedScore, fideKFactor, scoreForWhite } from "./elo";
import { foldStanding, legendsPoints, type LegendsGameInput } from "./legends";
import { performanceRating } from "./performance";

describe("expectedScore", () => {
  it("is even between equal players", () => {
    expect(expectedScore(2700, 2700)).toBeCloseTo(0.5, 10);
  });

  it("gives a 400-point favourite ten-to-one odds", () => {
    expect(expectedScore(2800, 2400)).toBeCloseTo(10 / 11, 6);
  });

  it("is symmetric: the pair of expectations sums to one", () => {
    expect(expectedScore(2830, 2650) + expectedScore(2650, 2830)).toBeCloseTo(1, 10);
  });
});

describe("scoreForWhite", () => {
  it("maps PGN results to points", () => {
    expect(scoreForWhite("1-0")).toBe(1);
    expect(scoreForWhite("0-1")).toBe(0);
    expect(scoreForWhite("1/2-1/2")).toBe(0.5);
  });
});

describe("fideKFactor", () => {
  it("uses 10 for established classical players above 2400", () => {
    expect(fideKFactor("classical", 2750, 120)).toBe(10);
  });

  it("uses a flat 20 for rapid and blitz regardless of strength", () => {
    expect(fideKFactor("rapid", 2800, 500)).toBe(20);
    expect(fideKFactor("blitz", 2500, 500)).toBe(20);
  });
});

describe("legendsPoints", () => {
  it("holds each player to their own bar", () => {
    // A 2830 drawing a 2700 has underperformed; a 2700 drawing a 2700 has not.
    const elite = legendsPoints({
      memberRating: 2830,
      opponentRating: 2700,
      score: 0.5,
      k: 10,
    });
    const par = legendsPoints({
      memberRating: 2700,
      opponentRating: 2700,
      score: 0.5,
      k: 10,
    });

    expect(elite.points).toBeLessThan(0);
    expect(par.points).toBeCloseTo(0, 10);
  });

  it("pays little for beating a much weaker opponent", () => {
    const easy = legendsPoints({
      memberRating: 2800,
      opponentRating: 2400,
      score: 1,
      k: 10,
    });
    const hard = legendsPoints({
      memberRating: 2800,
      opponentRating: 2800,
      score: 1,
      k: 10,
    });

    expect(easy.points).toBeGreaterThan(0);
    expect(easy.points).toBeLessThan(hard.points);
  });

  it("awards nothing for scoring exactly to expectation", () => {
    const expected = expectedScore(2780, 2700);
    const { points } = legendsPoints({
      memberRating: 2780,
      opponentRating: 2700,
      score: expected,
      k: 10,
    });
    expect(points).toBeCloseTo(0, 10);
  });
});

describe("the league does not need a minimum-games gate", () => {
  const perfectShortRun: LegendsGameInput[] = Array.from({ length: 5 }, () => ({
    memberRating: 2700,
    opponentRating: 2700,
    score: 1,
    k: 10,
  }));

  const solidLongRun: LegendsGameInput[] = Array.from({ length: 60 }, () => ({
    memberRating: 2700,
    opponentRating: 2700,
    score: 0.6,
    k: 10,
  }));

  it("keeps a flawless short run below a long competent one", () => {
    // This is the whole argument for a counting stat: a small sample yields a
    // small total, so nobody reaches the top on five lucky games.
    const short = foldStanding(perfectShortRun);
    const long = foldStanding(solidLongRun);

    expect(short.points).toBeLessThan(long.points);
    // ...even though the short run's *rate* is far better.
    expect(short.pointsPerGame).toBeGreaterThan(long.pointsPerGame);
  });
});

describe("K is cosmetic", () => {
  it("scales every total alike, so it cannot reorder the table", () => {
    const players = [
      { memberRating: 2830, opponentRating: 2700, score: 1 },
      { memberRating: 2700, opponentRating: 2750, score: 0.5 },
      { memberRating: 2710, opponentRating: 2800, score: 0 },
    ];

    const order = (k: number) =>
      players
        .map((p, i) => ({ i, pts: legendsPoints({ ...p, k }).points }))
        .sort((a, b) => b.pts - a.pts)
        .map((p) => p.i);

    expect(order(10)).toEqual(order(40));
    expect(order(10)).toEqual(order(1));
  });
});

describe("foldStanding", () => {
  it("opens at the season's starting points and counts results", () => {
    const standing = foldStanding(
      [
        { memberRating: 2700, opponentRating: 2700, score: 1, k: 10 },
        { memberRating: 2700, opponentRating: 2700, score: 0.5, k: 10 },
        { memberRating: 2700, opponentRating: 2700, score: 0, k: 10 },
      ],
      2700,
    );

    expect(standing.games).toBe(3);
    expect(standing.wins).toBe(1);
    expect(standing.draws).toBe(1);
    expect(standing.losses).toBe(1);
    // +5, 0, -5 against even expectations nets out.
    expect(standing.points).toBeCloseTo(2700, 6);
  });

  it("reports zero rate rather than dividing by no games", () => {
    const standing = foldStanding([], 2700);
    expect(standing.pointsPerGame).toBe(0);
    expect(standing.points).toBe(2700);
  });
});

describe("performanceRating", () => {
  const opponents2700 = (n: number, score: number): PerfGames =>
    Array.from({ length: n }, () => ({ opponentRating: 2700, score }));

  type PerfGames = { opponentRating: number; score: number }[];

  it("recovers the opponent level from an even score", () => {
    const result = performanceRating(opponents2700(40, 0.5), {
      priorRating: 2700,
    });
    expect(result.rating).toBeCloseTo(2700, 1);
  });

  it("stays finite on a clean sweep, where the classic formula does not", () => {
    const games = opponents2700(3, 1);
    const result = performanceRating(games, { priorRating: 2750 });

    expect(result.ratingRaw).toBe(Number.POSITIVE_INFINITY);
    expect(Number.isFinite(result.rating)).toBe(true);
    expect(result.rating).toBeGreaterThan(2750);
    expect(result.rating).toBeLessThan(3200);
  });

  it("stays finite on a whitewash too", () => {
    const result = performanceRating(opponents2700(3, 0), {
      priorRating: 2750,
    });
    expect(result.ratingRaw).toBe(Number.NEGATIVE_INFINITY);
    expect(Number.isFinite(result.rating)).toBe(true);
    expect(result.rating).toBeLessThan(2750);
  });

  it("shrinks a short sample toward the player's own level", () => {
    const short = performanceRating(opponents2700(4, 1), { priorRating: 2700 });
    const long = performanceRating(opponents2700(40, 1), { priorRating: 2700 });

    // Both swept, but the long run has earned a far higher estimate.
    expect(long.rating).toBeGreaterThan(short.rating);
  });

  it("narrows the interval as evidence accumulates", () => {
    const short = performanceRating(opponents2700(5, 0.6), { priorRating: 2700 });
    const long = performanceRating(opponents2700(60, 0.6), { priorRating: 2700 });

    expect(long.standardError).toBeLessThan(short.standardError);
  });

  it("ranks a long competent run above a short dazzling one on the lower bound", () => {
    // The point of sorting on ratingLower: this ordering falls out of the
    // statistics, with no minimum-games rule doing the work.
    const dazzling = performanceRating(opponents2700(8, 0.875), {
      priorRating: 2700,
    });
    const steady = performanceRating(opponents2700(60, 0.65), {
      priorRating: 2700,
    });

    expect(dazzling.rating).toBeGreaterThan(steady.rating);
    expect(dazzling.ratingLower).toBeLessThan(steady.ratingLower);
  });

  it("treats opposition spread symmetrically about the estimate as neutral", () => {
    // A property of the logistic model worth knowing: because
    // E(R, R - d) + E(R, R + d) === 1 exactly, beating someone d above you and
    // losing to someone d below you is worth precisely the same as splitting
    // with two equals. Spread alone is not evidence; asymmetry is.
    const flat = performanceRating(
      [
        { opponentRating: 2700, score: 1 },
        { opponentRating: 2700, score: 0 },
      ],
      { priorRating: 2700 },
    );
    const spread = performanceRating(
      [
        { opponentRating: 2900, score: 1 },
        { opponentRating: 2500, score: 0 },
      ],
      { priorRating: 2700 },
    );

    expect(spread.opponentAverage).toBeCloseTo(flat.opponentAverage, 6);
    expect(spread.rating).toBeCloseTo(flat.rating, 4);
  });

  it("reads each game on its own terms, not through the opponent average", () => {
    // Two wins over 2500s and a loss to a 2900. The classic formula flattens
    // the field to its mean and reads a bonus off 66.7%; the fit knows that
    // beating a 2500 proves little and the loss to a 2900 costs little, and
    // lands meaningfully higher.
    const games = [
      { opponentRating: 2500, score: 1 },
      { opponentRating: 2500, score: 1 },
      { opponentRating: 2900, score: 0 },
    ];
    const result = performanceRating(games, {
      priorRating: 2700,
      priorWeight: 0,
    });

    expect(result.opponentAverage).toBeCloseTo(2633.33, 1);
    expect(result.rating).toBeGreaterThan(result.ratingRaw);
  });

  it("falls back to the player's own rating with no games at all", () => {
    const result = performanceRating([], { priorRating: 2742 });
    expect(result.rating).toBe(2742);
    expect(result.games).toBe(0);
  });
});
