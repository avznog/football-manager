-- A formation per team (decision 239).
--
-- The owner: « now I need to be able to change it per team. And the current teams must not be
-- changed. » Four shapes, counted without the goalkeeper: 2-3-1 (the one every team plays today),
-- 3-2-1, 2-2-2 and 3-1-2, with one new position « Latéral » for the side defenders of a back three.
--
-- 1. `LAT` « Latéral » exists, on the `DEF` line, because the slots below reference it. Same
--    `ON CONFLICT DO NOTHING` as `0012`; the positions are re-sorted so `LAT` reads after `DC`.
--
-- 2. Three retired built-ins become the new shapes **in place** — same formation rows, same slot ids,
--    matched on `sort` 1..7 — rather than new rows beside them, because their labels are the new
--    shapes' labels (`1-3-2-1`, `1-2-2-2`, `1-3-1-2`) and the seeder identifies a built-in by label.
--    It is safe only because nothing was ever played on them: checked on production (2026-12-01:
--    zero lineups, and every slot id in the event log belongs to the 1-2-3-1), and checked again
--    here — the block raises, and the migration rolls back, if any lineup or event references them.
--
-- 3. `teams.formation_id`, backfilled with the built-in 1-2-3-1 for every team that exists, then
--    `NOT NULL`. That is « the current teams must not be changed ».
--
-- Idempotent where it matters: a second run inserts no position and rewrites the three shapes to the
-- values they already hold. The column add is not re-runnable, which is what the journal is for.

INSERT INTO "positions" ("code", "label_fr", "line", "default_x", "default_y", "sort") VALUES
	('LAT', 'Latéral', 'DEF', 160, 280, 3)
ON CONFLICT ("code") DO NOTHING;
--> statement-breakpoint
UPDATE "positions" SET "sort" = v."sort"
FROM (VALUES ('GB', 1), ('DC', 2), ('LAT', 3), ('MC', 4), ('AIL', 5), ('AT', 6)) AS v ("code", "sort")
WHERE "positions"."code" = v."code";
--> statement-breakpoint
DO $$
DECLARE
	used integer;
	rewritten integer;
BEGIN
	SELECT count(*) INTO used
	FROM "formation_slots" fs
	JOIN "formations" f ON f."id" = fs."formation_id"
	WHERE f."team_id" IS NULL
		AND f."label" IN ('1-3-2-1', '1-2-2-2', '1-3-1-2')
		AND (
			EXISTS (SELECT 1 FROM "lineup_slots" ls WHERE ls."formation_slot_id" = fs."id")
			OR EXISTS (SELECT 1 FROM "lineups" l WHERE l."formation_id" = f."id")
			OR EXISTS (
				SELECT 1 FROM "match_events" e
				WHERE e."payload"::text LIKE '%' || fs."id"::text || '%'
			)
		);
	IF used > 0 THEN
		RAISE EXCEPTION 'decision 239: % slot(s) of a retired built-in are referenced; refusing to rewrite them', used;
	END IF;

	UPDATE "formations" f SET "name" = v."name"
	FROM (VALUES
		('1-3-2-1', 'Défense à trois 1-3-2-1'),
		('1-2-2-2', 'Deux attaquants 1-2-2-2'),
		('1-3-1-2', 'Défense à trois 1-3-1-2')
	) AS v ("label", "name")
	WHERE f."team_id" IS NULL AND f."label" = v."label";

	UPDATE "formation_slots" fs
	SET "position_code" = v."position_code", "x" = v."x", "y" = v."y"
	FROM "formations" f, (VALUES
		('1-3-2-1', 1, 'GB', 500, 60),
		('1-3-2-1', 2, 'LAT', 160, 280),
		('1-3-2-1', 3, 'DC', 500, 240),
		('1-3-2-1', 4, 'LAT', 840, 280),
		('1-3-2-1', 5, 'MC', 330, 520),
		('1-3-2-1', 6, 'MC', 670, 520),
		('1-3-2-1', 7, 'AT', 500, 830),
		('1-2-2-2', 1, 'GB', 500, 60),
		('1-2-2-2', 2, 'DC', 330, 240),
		('1-2-2-2', 3, 'DC', 670, 240),
		('1-2-2-2', 4, 'MC', 330, 520),
		('1-2-2-2', 5, 'MC', 670, 520),
		('1-2-2-2', 6, 'AT', 330, 820),
		('1-2-2-2', 7, 'AT', 670, 820),
		('1-3-1-2', 1, 'GB', 500, 60),
		('1-3-1-2', 2, 'LAT', 160, 280),
		('1-3-1-2', 3, 'DC', 500, 240),
		('1-3-1-2', 4, 'LAT', 840, 280),
		('1-3-1-2', 5, 'MC', 500, 520),
		('1-3-1-2', 6, 'AT', 330, 820),
		('1-3-1-2', 7, 'AT', 670, 820)
	) AS v ("label", "sort", "position_code", "x", "y")
	WHERE fs."formation_id" = f."id" AND f."team_id" IS NULL
		AND f."label" = v."label" AND fs."sort" = v."sort";
	GET DIAGNOSTICS rewritten = ROW_COUNT;
	IF rewritten <> 21 THEN
		RAISE EXCEPTION 'decision 239: rewrote % slot(s) of the three shapes, expected 21', rewritten;
	END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "formation_id" uuid;
--> statement-breakpoint
UPDATE "teams" SET "formation_id" = (
	SELECT "id" FROM "formations"
	WHERE "team_id" IS NULL AND "label" = '1-2-3-1'
	ORDER BY "created_at"
	LIMIT 1
);
--> statement-breakpoint
ALTER TABLE "teams" ALTER COLUMN "formation_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_formation_id_formations_id_fk" FOREIGN KEY ("formation_id") REFERENCES "public"."formations"("id") ON DELETE no action ON UPDATE no action;
