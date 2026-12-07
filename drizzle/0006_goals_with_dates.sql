ALTER TABLE "tasks" ALTER COLUMN "date" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "habits" ADD COLUMN "days_per_week" integer;--> statement-breakpoint
ALTER TABLE "roadmaps" ADD COLUMN "main" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "roadmaps" ADD COLUMN "area" varchar(20) DEFAULT 'personal' NOT NULL;--> statement-breakpoint
-- Quarter main goals become main goals with dates: the quarters they were on
-- fill in missing start/end dates, and their habit carries the weekly minimum.
UPDATE "roadmaps" r SET
  "main" = true,
  "start_date" = COALESCE(r."start_date", q."first_day"),
  "end_date" = COALESCE(r."end_date", q."last_day")
FROM (
  SELECT "roadmap_id",
    MIN(make_date(split_part("quarter", '-Q', 1)::int, (split_part("quarter", '-Q', 2)::int - 1) * 3 + 1, 1)) AS "first_day",
    MAX((make_date(split_part("quarter", '-Q', 1)::int, (split_part("quarter", '-Q', 2)::int - 1) * 3 + 1, 1) + interval '3 months' - interval '1 day')::date) AS "last_day"
  FROM "quarter_goals" GROUP BY "roadmap_id"
) q
WHERE r."id" = q."roadmap_id";--> statement-breakpoint
UPDATE "habits" h SET "roadmap_id" = q."roadmap_id", "days_per_week" = q."days_per_week"
FROM "quarter_goals" q
WHERE q."habit_id" = h."id";--> statement-breakpoint
ALTER TABLE "quarter_goals" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "quarter_goals" CASCADE;
