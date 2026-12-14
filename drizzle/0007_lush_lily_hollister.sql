ALTER TABLE "league_standings" ADD COLUMN "recent_change" real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "league_standings" ADD COLUMN "recent_games" integer DEFAULT 0 NOT NULL;