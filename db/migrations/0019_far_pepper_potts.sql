CREATE TABLE "fsgt_archive_matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season" text NOT NULL,
	"group_id" integer NOT NULL,
	"group_label" text NOT NULL,
	"competition" text NOT NULL,
	"played_on" date NOT NULL,
	"home" text NOT NULL,
	"away" text NOT NULL,
	"home_norm" text NOT NULL,
	"away_norm" text NOT NULL,
	"score_raw" text,
	"home_goals" smallint,
	"away_goals" smallint,
	CONSTRAINT "fsgt_archive_matches_unique" UNIQUE("group_id","played_on","home_norm","away_norm")
);
--> statement-breakpoint
CREATE TABLE "fsgt_pages" (
	"url" text PRIMARY KEY NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	"parsed" jsonb NOT NULL,
	"ok" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "fsgt_team_id" integer;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "fsgt_group_id" integer;--> statement-breakpoint
CREATE INDEX "fsgt_archive_matches_home_idx" ON "fsgt_archive_matches" USING btree ("home_norm");--> statement-breakpoint
CREATE INDEX "fsgt_archive_matches_away_idx" ON "fsgt_archive_matches" USING btree ("away_norm");