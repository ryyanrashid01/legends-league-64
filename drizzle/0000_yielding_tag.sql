CREATE TYPE "public"."format" AS ENUM('classical', 'rapid', 'blitz');--> statement-breakpoint
CREATE TYPE "public"."game_source" AS ENUM('hf_backfill', 'lichess_broadcast');--> statement-breakpoint
CREATE TYPE "public"."membership_status" AS ENUM('active', 'dormant');--> statement-breakpoint
CREATE TYPE "public"."result" AS ENUM('1-0', '0-1', '1/2-1/2');--> statement-breakpoint
CREATE TABLE "broadcast_rounds" (
	"round_id" text PRIMARY KEY NOT NULL,
	"tournament_id" text NOT NULL,
	"tournament_name" text,
	"round_name" text,
	"starts_at" timestamp with time zone,
	"finished" boolean DEFAULT false NOT NULL,
	"fetched_at" timestamp with time zone,
	"game_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "games" (
	"id" serial PRIMARY KEY NOT NULL,
	"source" "game_source" NOT NULL,
	"source_ref" text,
	"external_key" text NOT NULL,
	"event" text,
	"site" text,
	"played_on" date,
	"round" text,
	"format" "format" NOT NULL,
	"white_player_id" integer,
	"black_player_id" integer,
	"white_name" text NOT NULL,
	"black_name" text NOT NULL,
	"white_fide_id" text,
	"black_fide_id" text,
	"white_elo" integer,
	"black_elo" integer,
	"white_title" text,
	"black_title" text,
	"result" "result" NOT NULL,
	"eco" text,
	"ply_count" integer,
	"pgn" text,
	"ingested_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ingest_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"job" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"ok" boolean,
	"games_seen" integer DEFAULT 0 NOT NULL,
	"games_inserted" integer DEFAULT 0 NOT NULL,
	"requests" integer DEFAULT 0 NOT NULL,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "league_ledger" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_year" integer NOT NULL,
	"format" "format" NOT NULL,
	"player_id" integer NOT NULL,
	"game_id" integer NOT NULL,
	"played_on" date NOT NULL,
	"member_rating" integer NOT NULL,
	"opponent_rating" integer NOT NULL,
	"score" real NOT NULL,
	"expected" real NOT NULL,
	"points" real NOT NULL,
	"running_total" real NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_memberships" (
	"season_year" integer NOT NULL,
	"format" "format" NOT NULL,
	"player_id" integer NOT NULL,
	"joined_on" date NOT NULL,
	"entry_rating" integer NOT NULL,
	"status" "membership_status" DEFAULT 'active' NOT NULL,
	"dropped_on" date,
	"peak_rating" integer,
	CONSTRAINT "league_memberships_season_year_format_player_id_pk" PRIMARY KEY("season_year","format","player_id")
);
--> statement-breakpoint
CREATE TABLE "league_standings" (
	"season_year" integer NOT NULL,
	"format" "format" NOT NULL,
	"player_id" integer NOT NULL,
	"points" real NOT NULL,
	"points_per_game" real NOT NULL,
	"games" integer NOT NULL,
	"wins" integer NOT NULL,
	"draws" integer NOT NULL,
	"losses" integer NOT NULL,
	"rank" integer,
	"previous_rank" integer,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "league_standings_season_year_format_player_id_pk" PRIMARY KEY("season_year","format","player_id")
);
--> statement-breakpoint
CREATE TABLE "performance_ratings" (
	"id" serial PRIMARY KEY NOT NULL,
	"player_id" integer NOT NULL,
	"format" "format" NOT NULL,
	"window" text NOT NULL,
	"window_start" date NOT NULL,
	"window_end" date NOT NULL,
	"games" integer NOT NULL,
	"score" real NOT NULL,
	"opponent_average" real NOT NULL,
	"rating_raw" real,
	"rating" real NOT NULL,
	"standard_error" real NOT NULL,
	"rating_lower" real NOT NULL,
	"rating_upper" real NOT NULL,
	"qualified" boolean NOT NULL,
	"rank" integer,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "player_ratings" (
	"player_id" integer NOT NULL,
	"period" date NOT NULL,
	"format" "format" NOT NULL,
	"rating" integer NOT NULL,
	"games" integer DEFAULT 0 NOT NULL,
	"k_factor" integer,
	CONSTRAINT "player_ratings_player_id_period_format_pk" PRIMARY KEY("player_id","period","format")
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" serial PRIMARY KEY NOT NULL,
	"fide_id" text NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"federation" text,
	"title" text,
	"sex" text,
	"birth_year" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "seasons" (
	"year" integer NOT NULL,
	"format" "format" NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"entry_threshold" integer NOT NULL,
	"starting_points" integer DEFAULT 2700 NOT NULL,
	"k_factor" integer NOT NULL,
	"performance_min_games" integer NOT NULL,
	"is_current" boolean DEFAULT false NOT NULL,
	CONSTRAINT "seasons_year_format_pk" PRIMARY KEY("year","format")
);
--> statement-breakpoint
CREATE TABLE "unmatched_players" (
	"id" serial PRIMARY KEY NOT NULL,
	"raw_name" text NOT NULL,
	"fide_id" text,
	"occurrences" integer DEFAULT 1 NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_player_id" integer,
	"ignored" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_white_player_id_players_id_fk" FOREIGN KEY ("white_player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_black_player_id_players_id_fk" FOREIGN KEY ("black_player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_ledger" ADD CONSTRAINT "league_ledger_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_ledger" ADD CONSTRAINT "league_ledger_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_memberships" ADD CONSTRAINT "league_memberships_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_standings" ADD CONSTRAINT "league_standings_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performance_ratings" ADD CONSTRAINT "performance_ratings_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_ratings" ADD CONSTRAINT "player_ratings_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unmatched_players" ADD CONSTRAINT "unmatched_players_resolved_player_id_players_id_fk" FOREIGN KEY ("resolved_player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "games_external_key_key" ON "games" USING btree ("external_key");--> statement-breakpoint
CREATE INDEX "games_white_idx" ON "games" USING btree ("white_player_id","played_on");--> statement-breakpoint
CREATE INDEX "games_black_idx" ON "games" USING btree ("black_player_id","played_on");--> statement-breakpoint
CREATE INDEX "games_played_on_idx" ON "games" USING btree ("played_on","format");--> statement-breakpoint
CREATE UNIQUE INDEX "league_ledger_game_player_key" ON "league_ledger" USING btree ("game_id","player_id","season_year","format");--> statement-breakpoint
CREATE INDEX "league_ledger_standings_idx" ON "league_ledger" USING btree ("season_year","format","player_id");--> statement-breakpoint
CREATE INDEX "league_memberships_season_idx" ON "league_memberships" USING btree ("season_year","format","status");--> statement-breakpoint
CREATE INDEX "league_standings_rank_idx" ON "league_standings" USING btree ("season_year","format","rank");--> statement-breakpoint
CREATE UNIQUE INDEX "performance_ratings_key" ON "performance_ratings" USING btree ("player_id","format","window");--> statement-breakpoint
CREATE INDEX "performance_ratings_rank_idx" ON "performance_ratings" USING btree ("format","window","rank");--> statement-breakpoint
CREATE INDEX "player_ratings_period_idx" ON "player_ratings" USING btree ("period","format");--> statement-breakpoint
CREATE UNIQUE INDEX "players_fide_id_key" ON "players" USING btree ("fide_id");--> statement-breakpoint
CREATE INDEX "players_name_key_idx" ON "players" USING btree ("name_key");--> statement-breakpoint
CREATE UNIQUE INDEX "unmatched_players_key" ON "unmatched_players" USING btree ("raw_name","fide_id");