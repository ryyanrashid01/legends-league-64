ALTER TABLE "games" ALTER COLUMN "format" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "time_control" text;--> statement-breakpoint
CREATE INDEX "games_unclassified_idx" ON "games" USING btree ("format");