CREATE TABLE "watched_events" (
	"pattern" text PRIMARY KEY NOT NULL,
	"elite_games" integer DEFAULT 0 NOT NULL,
	"last_seen" date,
	"source" text DEFAULT 'derived' NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE INDEX "watched_events_games_idx" ON "watched_events" USING btree ("elite_games");