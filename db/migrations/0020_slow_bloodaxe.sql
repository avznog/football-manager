ALTER TABLE "ratings" ADD COLUMN "comment" text;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "rating_comments_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_comment_length" CHECK (char_length("ratings"."comment") <= 280);