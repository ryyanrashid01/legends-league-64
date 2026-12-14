import { describe, expect, it } from "vitest";
import { parsePgn, pgnDateToIso } from "./pgn";
import { formatFromFideTc } from "./lichess";

// Trimmed from a real Lichess broadcast round export.
const SAMPLE = `[Event "Round 1: Schnaider, Ilan - Tari, Aryan"]
[Site "https://lichess.org/broadcast/x/round-1/BlO9e45R/cwd1A5ys"]
[Date "2026.12.12"]
[Round "1.1"]
[White "Schnaider, Ilan"]
[Black "Tari, Aryan"]
[Result "1/2-1/2"]
[WhiteElo "2465"]
[WhiteTitle "IM"]
[WhiteFideId "169013"]
[BlackElo "2650"]
[BlackTitle "GM"]
[BlackFideId "1510045"]
[TimeControl "90+30"]
[Variant "Standard"]
[GameURL "https://lichess.org/broadcast/x/round-1/BlO9e45R/cwd1A5ys"]

1. e4 { [%eval 0.18] } 1... c5 1/2-1/2


[Event "Round 1: Flores, Diego - Slipak, Sergio"]
[Date "2026.12.12"]
[Round "1.2"]
[White "Flores, Diego"]
[Black "Slipak, Sergio"]
[Result "1-0"]
[TimeControl "90+30"]

1. d4 d5 1-0
`;

describe("parsePgn", () => {
  it("splits a round export into its games", () => {
    const games = parsePgn(SAMPLE);
    expect(games).toHaveLength(2);
    expect(games[0].tags.White).toBe("Schnaider, Ilan");
    expect(games[1].tags.White).toBe("Flores, Diego");
  });

  it("reads the tags we build a game record from", () => {
    const [game] = parsePgn(SAMPLE);
    expect(game.tags.WhiteFideId).toBe("169013");
    expect(game.tags.BlackFideId).toBe("1510045");
    expect(game.tags.Result).toBe("1/2-1/2");
    expect(game.tags.TimeControl).toBe("90+30");
    expect(game.tags.Round).toBe("1.1");
    expect(game.tags.GameURL).toContain("cwd1A5ys");
  });

  it("keeps the movetext without trying to understand it", () => {
    const games = parsePgn(SAMPLE);
    expect(games[0].movetext).toContain("1. e4");
    expect(games[1].movetext).toContain("1. d4");
  });

  it("returns nothing for an empty export", () => {
    expect(parsePgn("")).toEqual([]);
    expect(parsePgn("\n\n  \n")).toEqual([]);
  });

  it("unescapes quotes inside a tag value", () => {
    const games = parsePgn('[Event "The \\"Big\\" Open"]\n\n1. e4 *\n');
    expect(games[0].tags.Event).toBe('The "Big" Open');
  });

  it("does not merge two games that share a blank line", () => {
    // A single blank line between movetext and the next game's tags is the
    // common case and must still split.
    const games = parsePgn('[White "A"]\n\n1. e4 1-0\n\n[White "B"]\n\n1. d4 0-1\n');
    expect(games).toHaveLength(2);
    expect(games.map((g) => g.tags.White)).toEqual(["A", "B"]);
  });
});

describe("pgnDateToIso", () => {
  it("converts a PGN date", () => {
    expect(pgnDateToIso("2026.12.12")).toBe("2026-12-12");
  });

  it("returns null for the unknown parts PGN allows", () => {
    expect(pgnDateToIso("2026.??.??")).toBeNull();
    expect(pgnDateToIso("????.??.??")).toBeNull();
    expect(pgnDateToIso(undefined)).toBeNull();
    expect(pgnDateToIso("12/12/2026")).toBeNull();
  });
});

describe("formatFromFideTc", () => {
  it("maps Lichess's own classification onto our pools", () => {
    // Preferred over parsing the organiser's free-text `tc`.
    expect(formatFromFideTc("standard")).toBe("classical");
    expect(formatFromFideTc("rapid")).toBe("rapid");
    expect(formatFromFideTc("blitz")).toBe("blitz");
  });

  it("returns null when absent or unrecognised", () => {
    expect(formatFromFideTc(null)).toBeNull();
    expect(formatFromFideTc(undefined)).toBeNull();
    expect(formatFromFideTc("correspondence")).toBeNull();
  });
});
