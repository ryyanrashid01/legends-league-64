ALTER TABLE "league_standings" ADD COLUMN "title_eligible" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "seasons" ADD COLUMN "title_min_games" integer DEFAULT 15 NOT NULL;