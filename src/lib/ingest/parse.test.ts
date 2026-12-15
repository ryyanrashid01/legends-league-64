import { describe, expect, it } from "vitest";
import {
  buildGameKey,
  detectVariant,
  eventPattern,
  matchesWatchlist,
  classifyFormat,
  extractFideId,
  normaliseName,
  isArmageddon,
  isUnplayed,
  isPlausibleGameDate,
  startingClocks,
  normaliseResult,
  timeControlSeconds,
} from "./parse";

describe("extractFideId", () => {
  it("pulls the id out of a FIDE profile URL", () => {
    // This is the shape the Lichess dataset actually uses.
    expect(extractFideId("https://ratings.fide.com/profile/1503014")).toBe(
      "1503014",
    );
  });

  it("accepts a bare id", () => {
    expect(extractFideId("4168119")).toBe("4168119");
  });

  it("returns null rather than guessing", () => {
    expect(extractFideId(null)).toBeNull();
    expect(extractFideId("")).toBeNull();
    expect(extractFideId("   ")).toBeNull();
    expect(extractFideId("unknown")).toBeNull();
  });
});

describe("timeControlSeconds", () => {
  it("reads the common broadcast form as minutes plus an increment", () => {
    // "90+30" is ninety MINUTES with a thirty-SECOND increment. Reading the 90
    // as seconds files the most common classical control in the data as blitz.
    expect(timeControlSeconds("90+30")).toBe(90 * 60 + 60 * 30);
    expect(timeControlSeconds("3+2")).toBe(3 * 60 + 60 * 2);
    expect(timeControlSeconds("10+5")).toBe(10 * 60 + 60 * 5);
    expect(timeControlSeconds("15+10")).toBe(15 * 60 + 60 * 10);
  });

  it("reads online speed controls as seconds, not hours", () => {
    // From the Speed Chess Championship, relayed on Lichess. Read as minutes
    // these become a sixty-hour and a three-hour game, and scored in the
    // classical league until this case existed.
    expect(timeControlSeconds("60+1")).toBe(60 + 60);
    expect(timeControlSeconds("180+1")).toBe(180 + 60);
    expect(timeControlSeconds("180+2")).toBe(180 + 120);
    expect(timeControlSeconds("120+1")).toBe(120 + 60);
  });

  it("still reads a real over-the-board control as minutes", () => {
    // The increment is what separates them: 30 seconds on a 60-minute game is
    // a real control, 1 second on one is not.
    expect(timeControlSeconds("60+30")).toBe(60 * 60 + 60 * 30);
    expect(timeControlSeconds("90+30")).toBe(90 * 60 + 60 * 30);
    expect(timeControlSeconds("45+10")).toBe(45 * 60 + 60 * 10);
    // Short bases stay minutes whatever the increment: 3+2 is blitz, not
    // three seconds.
    expect(timeControlSeconds("3+2")).toBe(3 * 60 + 60 * 2);
    expect(timeControlSeconds("5+0")).toBe(5 * 60);
    expect(timeControlSeconds("25+0")).toBe(25 * 60);
  });

  it("reads a large base as seconds, which is the true PGN form", () => {
    expect(timeControlSeconds("5400+30")).toBe(5400 + 1800);
    expect(timeControlSeconds("1800+3")).toBe(1800 + 180);
    expect(timeControlSeconds("600+5")).toBe(600 + 300);
  });

  it("sums every period of a PGN multi-period control, in seconds", () => {
    expect(timeControlSeconds("40/7200:20/3600:900+30")).toBe(
      7200 + 3600 + 900 + 1800,
    );
    expect(timeControlSeconds("40/5400+30:900+30")).toBe(5400 + 900 + 1800);
  });

  it("copes with the punctuation organisers actually type", () => {
    const ninetyThirty = 90 * 60 + 60 * 30;
    expect(timeControlSeconds("90 + 30")).toBe(ninetyThirty);
    expect(timeControlSeconds("90'+30''")).toBe(ninetyThirty);
    expect(timeControlSeconds("45m+10s")).toBe(45 * 60 + 60 * 10);
  });

  it("reads prose, including the non-English spellings in the data", () => {
    expect(timeControlSeconds("90 minutes + 30 seconds per move")).toBe(
      90 * 60 + 60 * 30,
    );
    expect(timeControlSeconds("90 min + 30 sek 40/15")).toBe(90 * 60 + 60 * 30);
    expect(
      timeControlSeconds("Rapid: 10 minutes for game with 3 seconds increment"),
    ).toBe(10 * 60 + 60 * 3);
  });

  it("handles a base with no increment", () => {
    expect(timeControlSeconds("600")).toBe(600);
    // A bare 90 has no increment to judge by and reads as minutes.
    expect(timeControlSeconds("90")).toBe(60 * 60 + 30 * 60);
  });

  it("returns null for untimed or unreadable controls", () => {
    expect(timeControlSeconds("-")).toBeNull();
    expect(timeControlSeconds("?")).toBeNull();
    expect(timeControlSeconds("")).toBeNull();
    expect(timeControlSeconds(null)).toBeNull();
    expect(timeControlSeconds("see the regulations")).toBeNull();
  });
});

describe("classifyFormat", () => {
  it("sorts online speed controls into the fast pools", () => {
    expect(classifyFormat("60+1")).toBe("blitz");
    expect(classifyFormat("180+1")).toBe("blitz");
    expect(classifyFormat("120+1")).toBe("blitz");
  });

  it("sorts the real-world controls into FIDE's three pools", () => {
    expect(classifyFormat("90+30")).toBe("classical");
    expect(classifyFormat("60+30")).toBe("classical");
    expect(classifyFormat("40/7200:20/3600:900+30")).toBe("classical");
    expect(classifyFormat("45+10")).toBe("rapid");
    expect(classifyFormat("15+10")).toBe("rapid");
    expect(classifyFormat("1800+3")).toBe("rapid");
    expect(classifyFormat("10+5")).toBe("rapid");
    expect(classifyFormat("3+2")).toBe("blitz");
    expect(classifyFormat("5+0")).toBe("blitz");
  });

  it("puts the boundaries where FIDE puts them", () => {
    // 60 minutes exactly is classical; 10 minutes exactly is blitz.
    expect(classifyFormat("3600")).toBe("classical");
    expect(classifyFormat("3599")).toBe("rapid");
    expect(classifyFormat("601")).toBe("rapid");
    expect(classifyFormat("600")).toBe("blitz");
  });

  it("refuses to classify what it cannot read", () => {
    expect(classifyFormat(null)).toBeNull();
    expect(classifyFormat("-")).toBeNull();
  });
});

describe("normaliseName", () => {
  it("collapses spelling variants to one key", () => {
    expect(normaliseName("Ding, Liren")).toBe("ding liren");
    expect(normaliseName("Dĭng Lìrén")).toBe("ding liren");
    expect(normaliseName("  Nepomniachtchi,   Ian ")).toBe(
      "nepomniachtchi ian",
    );
  });

  it("does not pretend word order is meaningful", () => {
    // "Surname, Given" and "Given Surname" do NOT collapse. This is why the
    // key is for grouping and search only, and FIDE id is the real join.
    expect(normaliseName("Carlsen, Magnus")).not.toBe(
      normaliseName("Magnus Carlsen"),
    );
  });
});

describe("buildGameKey", () => {
  it("prefers the Lichess game URL, which is stable", () => {
    const key = buildGameKey({
      gameUrl: "https://lichess.org/broadcast/a/b/olFFWcs6/QiiRpWao",
      white: "Nepomniachtchi, Ian",
      black: "Carlsen, Magnus",
      result: "1/2-1/2",
    });
    expect(key).toBe("url:https://lichess.org/broadcast/a/b/olFFWcs6/QiiRpWao");
  });

  it("falls back to the identifying facts when there is no URL", () => {
    const base = {
      event: "FIDE World Championship Match 2021",
      playedOn: "2021-11-26",
      white: "Nepomniachtchi, Ian",
      black: "Carlsen, Magnus",
      result: "1/2-1/2" as const,
    };
    expect(buildGameKey(base)).toBe(buildGameKey({ ...base, gameUrl: null }));
    expect(buildGameKey(base)).toContain("fact:");
  });

  it("gives the same game the same key from either ingest path", () => {
    // The backfill and the live fetcher must not duplicate a game between them.
    const fromBackfill = buildGameKey({
      gameUrl: "https://lichess.org/broadcast/x/y/z/Q1",
      white: "A, B",
      black: "C, D",
      result: "1-0",
    });
    const fromBroadcast = buildGameKey({
      gameUrl: " https://lichess.org/broadcast/x/y/z/Q1 ",
      white: "B A",
      black: "D C",
      result: "1-0",
    });
    expect(fromBackfill).toBe(fromBroadcast);
  });

  it("separates two boards of the same pairing in a team event", () => {
    const base = {
      event: "Olympiad",
      playedOn: "2024-09-15",
      white: "A, B",
      black: "C, D",
      result: "1-0" as const,
    };
    expect(buildGameKey({ ...base, board: 1 })).not.toBe(
      buildGameKey({ ...base, board: 2 }),
    );
  });
});

describe("normaliseResult", () => {
  it("accepts the three real results", () => {
    expect(normaliseResult("1-0")).toBe("1-0");
    expect(normaliseResult("0-1")).toBe("0-1");
    expect(normaliseResult("1/2-1/2")).toBe("1/2-1/2");
    expect(normaliseResult("½-½")).toBe("1/2-1/2");
  });

  it("drops games with no decisive outcome recorded", () => {
    expect(normaliseResult("*")).toBeNull();
    expect(normaliseResult(null)).toBeNull();
  });
});

describe("isPlausibleGameDate", () => {
  it("accepts dates a broadcast game could really carry", () => {
    expect(isPlausibleGameDate("2026-12-12")).toBe(true);
    expect(isPlausibleGameDate("1999-01-01")).toBe(true);
  });

  it("rejects the mistyped centuries that appear in real PGN", () => {
    // "0012-10-12" is in the live data and would poison any season window.
    expect(isPlausibleGameDate("0012-10-12")).toBe(false);
    expect(isPlausibleGameDate("1889-05-01")).toBe(false);
    expect(isPlausibleGameDate("3000-01-01")).toBe(false);
  });

  it("rejects anything that is not a plain ISO date", () => {
    expect(isPlausibleGameDate(null)).toBe(false);
    expect(isPlausibleGameDate("2026-12")).toBe(false);
    expect(isPlausibleGameDate("12/12/2026")).toBe(false);
  });
});

describe("detectVariant", () => {
  it("catches the Chess960 events that tag themselves as Standard", () => {
    // These were scoring in the classical league until this existed.
    expect(detectVariant("Freestyle Chess Grand Slam Tour Knock Out")).toBe("chess960");
    expect(detectVariant("FIDE World Fischer Random Championship - Group A")).toBe("chess960");
    expect(detectVariant("Biel Chess Festival GM1-960")).toBe("chess960");
    expect(detectVariant("Accentus Chess 960")).toBe("chess960");
  });

  it("leaves standard events alone", () => {
    expect(detectVariant("Tata Steel Masters 2024")).toBeNull();
    expect(detectVariant("Norway Chess")).toBeNull();
    expect(detectVariant(null)).toBeNull();
  });

  it("does not mistake a year in a player's name for the variant", () => {
    // "Round 4: Ral Lustig, Melvin - Eriksson, Hans 1960" is in the real data.
    expect(detectVariant("Round 4: Ral Lustig, Melvin - Eriksson, Hans 1960")).toBeNull();
  });
});

describe("detectVariant", () => {
  it("catches the Chess960 events that tag themselves as Standard", () => {
    // These were scoring in the classical league until this existed.
    expect(detectVariant("Freestyle Chess Grand Slam Tour Knock Out")).toBe("chess960");
    expect(detectVariant("FIDE World Fischer Random Championship - Group A")).toBe("chess960");
    expect(detectVariant("Biel Chess Festival GM1-960")).toBe("chess960");
    expect(detectVariant("Accentus Chess 960")).toBe("chess960");
  });

  it("leaves standard events alone", () => {
    expect(detectVariant("Tata Steel Masters 2024")).toBeNull();
    expect(detectVariant("Norway Chess")).toBeNull();
    expect(detectVariant(null)).toBeNull();
  });

  it("does not mistake a year in a player's name for the variant", () => {
    // "Round 4: Ral Lustig, Melvin - Eriksson, Hans 1960" is in the real data.
    expect(detectVariant("Round 4: Ral Lustig, Melvin - Eriksson, Hans 1960")).toBeNull();
  });
});

describe("eventPattern", () => {
  it("strips years and group suffixes so one event is one key", () => {
    expect(eventPattern("Tata Steel Masters 2024")).toBe("tata steel masters");
    expect(eventPattern("Sunway Sitges 2026 | Group A")).toBe("sunway sitges");
    expect(eventPattern("Schachbundesliga 24/25")).toBe("schachbundesliga 24/25");
  });

  it("returns an empty key for nothing", () => {
    expect(eventPattern(null)).toBe("");
    expect(eventPattern("  ")).toBe("");
  });
});

describe("matchesWatchlist", () => {
  const patterns = ["norway chess", "tata steel masters", "fide grand swiss"];

  it("matches an event the watchlist names", () => {
    expect(matchesWatchlist("Norway Chess 2026", patterns)).toBe(true);
    expect(matchesWatchlist("FIDE Grand Swiss 2025", patterns)).toBe(true);
  });

  it("matches loosely, because organisers rename events year to year", () => {
    // "Tata Steel Chess Masters" vs the stored "tata steel masters".
    expect(matchesWatchlist("Tata Steel Masters 2027 | Round 3", patterns)).toBe(true);
  });

  it("rejects the amateur and youth broadcasts that make up most of the feed", () => {
    expect(
      matchesWatchlist("18th Penang Heritage City International Open 2026", patterns),
    ).toBe(false);
    expect(matchesWatchlist("2026 US National Grade Championships", patterns)).toBe(false);
    expect(matchesWatchlist(null, patterns)).toBe(false);
  });

  it("ignores patterns too short to mean anything", () => {
    expect(matchesWatchlist("Norway Chess 2026", ["a", "xy"])).toBe(false);
  });
});

describe("isArmageddon", () => {
  // Real movetext from Norway Chess 2026: White 10:00, Black 7:00.
  const armageddon =
    "1. Nf3 { [%eval 0.1] [%clk 0:09:58] } 1... d5 { [%eval 0.18] [%clk 0:06:59] } 2. e3 { [%clk 0:09:57] } 2... Nf6 { [%clk 0:06:54] }";
  const classical =
    "1. e4 { [%eval 0.18] [%clk 1:30:53] } 1... c5 { [%eval 0.32] [%clk 1:30:41] } 2. Nc3 { [%clk 1:30:55] } 2... Nc6 { [%clk 1:30:54] }";

  it("reads each player's highest clock, not their first", () => {
    expect(startingClocks(armageddon)).toEqual({ white: 598, black: 419 });
  });

  it("calls a game with unequal clocks an Armageddon", () => {
    expect(isArmageddon(armageddon)).toBe(true);
  });

  it("leaves a normal game alone", () => {
    expect(isArmageddon(classical)).toBe(false);
  });

  it("does not mistake a long think on move one for an Armageddon", () => {
    // Two Candidates 2026 games were wrongly excluded this way: White spent
    // five minutes on his first move of a two-hour game, so his first clock
    // reading sat five minutes under Black's.
    const longThink =
      "1. d4 { [%clk 1:55:02] } 1... Nf6 { [%clk 1:59:51] } 2. c4 { [%clk 1:54:30] } 2... e6 { [%clk 1:59:10] }";
    expect(isArmageddon(longThink)).toBe(false);
  });

  it("still catches a short Armageddon where the gap is proportionally large", () => {
    const short =
      "1. e4 { [%clk 0:05:00] } 1... c5 { [%clk 0:04:00] } 2. Nf3 { [%clk 0:04:55] } 2... d6 { [%clk 0:03:55] }";
    expect(isArmageddon(short)).toBe(true);
  });

  it("says no when there are no clocks to read", () => {
    expect(isArmageddon(null)).toBe(false);
    expect(isArmageddon("1. e4 c5 2. Nf3")).toBe(false);
    expect(startingClocks(null)).toEqual({ white: null, black: null });
  });
});

describe("isUnplayed", () => {
  it("catches a forfeit, which is a result with no moves", () => {
    // Real movetext from a Total Chess round: the bare result token.
    expect(isUnplayed("0-1")).toBe(true);
    expect(isUnplayed("1-0")).toBe(true);
    expect(isUnplayed("  1/2-1/2  ")).toBe(true);
  });

  it("leaves a played game alone, however short", () => {
    expect(isUnplayed("1. e4 c5 2. Nf3 1-0")).toBe(false);
    expect(isUnplayed("1. e4 { [%clk 0:03:01] } 1... c5 0-1")).toBe(false);
  });

  it("does not judge a game whose movetext we never stored", () => {
    // The historical backfill omits movetext to keep the download small.
    expect(isUnplayed(null)).toBe(false);
    expect(isUnplayed(undefined)).toBe(false);
  });

  it("treats an empty movetext as unplayed", () => {
    expect(isUnplayed("")).toBe(true);
  });
});
