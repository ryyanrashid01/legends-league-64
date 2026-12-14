ALTER TABLE "league_standings" ADD COLUMN "live_points" real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "league_standings" ADD COLUMN "live_games" integer DEFAULT 0 NOT NULL;