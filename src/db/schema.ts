import {
  pgTable,
  pgEnum,
  text,
  integer,
  real,
  date,
  timestamp,
  boolean,
  serial,
  primaryKey,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

/** FIDE keeps three separate rating pools. We never mix them. */
export const formatEnum = pgEnum("format", ["classical", "rapid", "blitz"]);

/** Where a game record came from, so we can re-pull or distrust a source later. */
export const gameSourceEnum = pgEnum("game_source", [
  "hf_backfill",
  "lichess_broadcast",
]);

export const resultEnum = pgEnum("result", ["1-0", "0-1", "1/2-1/2"]);

/**
 * Membership status within a season.
 *  active  — currently at or above the entry threshold
 *  dormant — crossed the threshold earlier this season but has since dropped
 *            below it. Stays in the table and keeps every point earned, but is
 *            rendered de-emphasised so it does not compete for attention with
 *            the players still above the line.
 */
export const membershipStatusEnum = pgEnum("membership_status", [
  "active",
  "dormant",
]);

// ---------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------

/**
 * One row per human. `fideId` is the canonical identity; we join on it and
 * never on name. Broadcast PGN spells names inconsistently ("Giri, Anish" vs
 * "Anish Giri" vs transliterations), so name matching is for display only.
 */
export const players = pgTable(
  "players",
  {
    id: serial("id").primaryKey(),
    fideId: text("fide_id").notNull(),
    name: text("name").notNull(),
    /** Normalised for search: lowercase, unaccented, "surname given". */
    nameKey: text("name_key").notNull(),
    federation: text("federation"),
    title: text("title"),
    sex: text("sex"),
    birthYear: integer("birth_year"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("players_fide_id_key").on(t.fideId),
    index("players_name_key_idx").on(t.nameKey),
  ],
);

/**
 * Monthly FIDE rating snapshots, straight from the published rating lists.
 * `games` is FIDE's own count of games played in the period — we diff it
 * against how many games we actually ingested to report per-player coverage.
 */
export const playerRatings = pgTable(
  "player_ratings",
  {
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    /** First day of the FIDE rating period. */
    period: date("period").notNull(),
    format: formatEnum("format").notNull(),
    rating: integer("rating").notNull(),
    games: integer("games").notNull().default(0),
    kFactor: integer("k_factor"),
  },
  (t) => [
    primaryKey({ columns: [t.playerId, t.period, t.format] }),
    index("player_ratings_period_idx").on(t.period, t.format),
  ],
);

// ---------------------------------------------------------------------------
// Games
// ---------------------------------------------------------------------------

/**
 * One row per over-the-board game. Players are nullable because a PGN may
 * arrive without a FIDE ID; those land in `unmatchedPlayers` for resolution
 * rather than being silently fuzzy-matched.
 */
export const games = pgTable(
  "games",
  {
    id: serial("id").primaryKey(),
    source: gameSourceEnum("source").notNull(),
    /** Lichess broadcast round id, or the backfill shard, for traceability. */
    sourceRef: text("source_ref"),
    /** Deterministic dedupe key. See buildGameKey(). */
    externalKey: text("external_key").notNull(),

    event: text("event"),
    site: text("site"),
    playedOn: date("played_on"),
    round: text("round"),
    /**
     * Null when the source's free-text time control could not be read. The game
     * is still stored, with `timeControl` kept verbatim, so it can be classified
     * later by an event-level rule instead of being discarded at ingest.
     */
    format: formatEnum("format"),
    /** Exactly as the source gave it, however it was typed. */
    timeControl: text("time_control"),
    /**
     * Which structural field decided `format`:
     *   time_control — parsed from the game's own TimeControl tag
     *   fide_tc      — Lichess's per-tournament classification
     * Null means undetermined, and an undetermined game never scores. Guessing
     * from the event name is deliberately not an option: names change year to
     * year, and an event-level guess cannot tell a Norway Chess classical game
     * from the Armageddon played straight after it, which is how Nakamura came
     * to "beat" Carlsen in a game that was drawn.
     */
    formatSource: text("format_source"),
    /**
     * Null for standard chess. Broadcast PGN usually tags Chess960 events as
     * "Standard", so this is detected from the event name as well. Stored
     * rather than discarded so a Fischer Random league can use it later.
     */
    variant: text("variant"),

    whitePlayerId: integer("white_player_id").references(() => players.id),
    blackPlayerId: integer("black_player_id").references(() => players.id),
    whiteName: text("white_name").notNull(),
    blackName: text("black_name").notNull(),
    whiteFideId: text("white_fide_id"),
    blackFideId: text("black_fide_id"),
    whiteElo: integer("white_elo"),
    blackElo: integer("black_elo"),
    whiteTitle: text("white_title"),
    blackTitle: text("black_title"),

    /**
     * True when the game has a result but no moves — a forfeit. FIDE does not
     * rate those, so they are stored and excluded rather than scored.
     */
    unplayed: boolean("unplayed").notNull().default(false),
    result: resultEnum("result").notNull(),
    eco: text("eco"),
    plyCount: integer("ply_count"),
    pgn: text("pgn"),

    ingestedAt: timestamp("ingested_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("games_external_key_key").on(t.externalKey),
    index("games_white_idx").on(t.whitePlayerId, t.playedOn),
    index("games_black_idx").on(t.blackPlayerId, t.playedOn),
    index("games_played_on_idx").on(t.playedOn, t.format),
    index("games_unclassified_idx").on(t.format),
  ],
);

/**
 * Reconciliation queue: names seen in PGN that we could not resolve to a
 * player. Reviewed by hand or by a rule, never guessed at ingest time.
 */
export const unmatchedPlayers = pgTable(
  "unmatched_players",
  {
    id: serial("id").primaryKey(),
    rawName: text("raw_name").notNull(),
    fideId: text("fide_id"),
    occurrences: integer("occurrences").notNull().default(1),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    resolvedPlayerId: integer("resolved_player_id").references(() => players.id),
    ignored: boolean("ignored").notNull().default(false),
  },
  (t) => [uniqueIndex("unmatched_players_key").on(t.rawName, t.fideId)],
);

// ---------------------------------------------------------------------------
// Seasons and the Legends League
// ---------------------------------------------------------------------------

/**
 * A season is a (year, format) pair. `entryThreshold` is the rating at which a
 * player joins the league — 2700 for classical, but blitz and rapid pools sit
 * differently so each format carries its own number.
 */
export const seasons = pgTable(
  "seasons",
  {
    year: integer("year").notNull(),
    format: formatEnum("format").notNull(),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    entryThreshold: integer("entry_threshold").notNull(),
    /** Every player's league score opens here. A scoreboard origin, not a rating. */
    startingPoints: integer("starting_points").notNull().default(2700),
    /** K used to scale the points axis. Does not affect ordering. */
    kFactor: integer("k_factor").notNull(),
    /** Games needed to qualify for the *performance* table. */
    performanceMinGames: integer("performance_min_games").notNull(),
    /**
     * Games needed to be in the running for the season title.
     *
     * Not a gate on the table: everyone who joined the league is listed and
     * keeps their points. This only marks who is competing for the year, the
     * way a batting title has a plate-appearance qualification while the stats
     * page still shows every player.
     */
    titleMinGames: integer("title_min_games").notNull().default(15),
    isCurrent: boolean("is_current").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.year, t.format] })],
);

/**
 * A player's entry into one season's league. Rolling admission: a player joins
 * the day they first cross the threshold, and `joinedOn` is kept so the table
 * can show how much of the season they were actually eligible for. Games played
 * before `joinedOn` do not score.
 */
export const leagueMemberships = pgTable(
  "league_memberships",
  {
    seasonYear: integer("season_year").notNull(),
    format: formatEnum("format").notNull(),
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    joinedOn: date("joined_on").notNull(),
    entryRating: integer("entry_rating").notNull(),
    status: membershipStatusEnum("status").notNull().default("active"),
    /** Set when status flips to dormant, for the player's history timeline. */
    droppedOn: date("dropped_on"),
    peakRating: integer("peak_rating"),
  },
  (t) => [
    primaryKey({ columns: [t.seasonYear, t.format, t.playerId] }),
    index("league_memberships_season_idx").on(t.seasonYear, t.format, t.status),
  ],
);

/**
 * Append-only ledger: one row per scoring game, holding the expectation the
 * player was measured against and the points it produced. Keeping the ledger
 * rather than only the total means every number on the site is auditable back
 * to a single game.
 */
export const leagueLedger = pgTable(
  "league_ledger",
  {
    id: serial("id").primaryKey(),
    seasonYear: integer("season_year").notNull(),
    format: formatEnum("format").notNull(),
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    playedOn: date("played_on").notNull(),
    /** The member's real FIDE rating at the time: the bar they were held to. */
    memberRating: integer("member_rating").notNull(),
    opponentRating: integer("opponent_rating").notNull(),
    /** 1, 0.5 or 0. */
    score: real("score").notNull(),
    expected: real("expected").notNull(),
    /** k * (score - expected). */
    points: real("points").notNull(),
    runningTotal: real("running_total").notNull(),
  },
  (t) => [
    uniqueIndex("league_ledger_game_player_key").on(
      t.gameId,
      t.playerId,
      t.seasonYear,
      t.format,
    ),
    index("league_ledger_standings_idx").on(t.seasonYear, t.format, t.playerId),
  ],
);

/**
 * Materialised standings, rebuilt from the ledger. Holds both the counting
 * number (points) and the rate number (points per game) so neither has to
 * pretend to be the whole story.
 */
export const leagueStandings = pgTable(
  "league_standings",
  {
    seasonYear: integer("season_year").notNull(),
    format: formatEnum("format").notNull(),
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    points: real("points").notNull(),
    pointsPerGame: real("points_per_game").notNull(),
    games: integer("games").notNull(),
    wins: integer("wins").notNull(),
    draws: integer("draws").notNull(),
    losses: integer("losses").notNull(),
    rank: integer("rank"),
    /** Rank as of the previous recompute, for movement arrows. */
    previousRank: integer("previous_rank"),
    /**
     * Of `points`, how much comes from games played since the last published
     * FIDE list — the live tail, computed from broadcasts.
     *
     * The settled part of a season comes from the monthly lists and cannot be
     * wrong; only this tail depends on game coverage, and it spans days rather
     * than a year, over current broadcasts where coverage is strongest. Kept
     * separate so the site can show which part of a figure is provisional.
     */
    livePoints: real("live_points").notNull().default(0),
    liveGames: integer("live_games").notNull().default(0),
    /**
     * Rating change over the most recent published period — momentum.
     *
     * Taken from the FIDE lists rather than from recent games, so it is
     * complete and comparable across every member. A figure derived from the
     * games we happen to hold would be a different number for each player
     * depending on how well that month was covered.
     */
    recentChange: real("recent_change").notNull().default(0),
    /** Games FIDE counted in that period. */
    recentGames: integer("recent_games").notNull().default(0),
    /** Has enough games to be in the running for the season title. */
    titleEligible: boolean("title_eligible").notNull().default(true),
    computedAt: timestamp("computed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.seasonYear, t.format, t.playerId] }),
    index("league_standings_rank_idx").on(t.seasonYear, t.format, t.rank),
  ],
);

// ---------------------------------------------------------------------------
// Performance ratings
// ---------------------------------------------------------------------------

/**
 * Performance over a window, computed against opponents' real ratings. Stored
 * per (window, player) so month/month and full-year live in one table.
 *
 * `ratingLower` is the number the table sorts on: the bottom of the credible
 * interval, so a small sample sorts below a large one of the same estimate
 * without needing an arbitrary cutoff to do that work.
 */
export const performanceRatings = pgTable(
  "performance_ratings",
  {
    id: serial("id").primaryKey(),
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    format: formatEnum("format").notNull(),
    /** "2026" for a season, "2026-04" for a month. */
    window: text("window").notNull(),
    windowStart: date("window_start").notNull(),
    windowEnd: date("window_end").notNull(),

    games: integer("games").notNull(),
    score: real("score").notNull(),
    opponentAverage: real("opponent_average").notNull(),
    /** Opponent average + dp, undefined-prone, kept for comparison only. */
    ratingRaw: real("rating_raw"),
    /** Shrunk toward the player's own rating; always defined. */
    rating: real("rating").notNull(),
    standardError: real("standard_error").notNull(),
    ratingLower: real("rating_lower").notNull(),
    ratingUpper: real("rating_upper").notNull(),
    /** False when below the season's performanceMinGames. Shown, not ranked. */
    qualified: boolean("qualified").notNull(),
    rank: integer("rank"),
    computedAt: timestamp("computed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("performance_ratings_key").on(t.playerId, t.format, t.window),
    index("performance_ratings_rank_idx").on(t.format, t.window, t.rank),
  ],
);

// ---------------------------------------------------------------------------
// Observability
// ---------------------------------------------------------------------------

/** One row per ingest run, so a quiet failure is visible rather than inferred. */
export const ingestRuns = pgTable("ingest_runs", {
  id: serial("id").primaryKey(),
  job: text("job").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  ok: boolean("ok"),
  gamesSeen: integer("games_seen").notNull().default(0),
  gamesInserted: integer("games_inserted").notNull().default(0),
  requests: integer("requests").notNull().default(0),
  note: text("note"),
});

/** Broadcast rounds already pulled. A finished round never changes, so we
 *  fetch each one exactly once, ever. */
export const broadcastRounds = pgTable("broadcast_rounds", {
  roundId: text("round_id").primaryKey(),
  tournamentId: text("tournament_id").notNull(),
  tournamentName: text("tournament_name"),
  roundName: text("round_name"),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  finished: boolean("finished").notNull().default(false),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }),
  gameCount: integer("game_count").notNull().default(0),
});

/**
 * The curated list of events worth fetching.
 *
 * Walking every broadcast Lichess carries means thousands of rounds of youth
 * championships and amateur opens for the handful that contain a 2700 player —
 * hours of polite crawling to find minutes of relevant chess. Instead the
 * history already in `games` says which events elite players actually turn up
 * to, and the live crawl fetches only those.
 *
 * `pattern` is the event name with years and group suffixes stripped, so
 * "Tata Steel Masters 2024" and "Tata Steel Masters 2026" are one entry.
 */
export const watchedEvents = pgTable(
  "watched_events",
  {
    pattern: text("pattern").primaryKey(),
    /** Elite games seen under this pattern, for ranking and review. */
    eliteGames: integer("elite_games").notNull().default(0),
    /** Most recent date an elite game was played under it. */
    lastSeen: date("last_seen"),
    /** derived (from history) or manual (added by hand). */
    source: text("source").notNull().default("derived"),
    /** Set false to stop fetching an event without deleting the record. */
    active: boolean("active").notNull().default(true),
  },
  (t) => [index("watched_events_games_idx").on(t.eliteGames)],
);
