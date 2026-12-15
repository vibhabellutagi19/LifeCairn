ALTER TABLE "roadmaps" ALTER COLUMN "area" SET DEFAULT 'other';--> statement-breakpoint
ALTER TABLE "year_plans" ALTER COLUMN "area" SET DEFAULT 'other';--> statement-breakpoint
-- Areas become Career, Health, Money, Relationship and Other. Work and
-- Learning are Career; a roadmap left on the old default (Personal) takes its
-- area from its category; Travel and Personal are Other.
UPDATE "roadmaps" SET "area" = 'career' WHERE "area" IN ('work', 'learning');--> statement-breakpoint
UPDATE "roadmaps" SET "area" = CASE lower(trim("category"))
    WHEN 'career' THEN 'career' WHEN 'work' THEN 'career' WHEN 'learning' THEN 'career'
    WHEN 'health' THEN 'health'
    WHEN 'money' THEN 'money' WHEN 'finance' THEN 'money' WHEN 'wealth' THEN 'money'
    WHEN 'relationship' THEN 'relationship' WHEN 'relationships' THEN 'relationship' WHEN 'family' THEN 'relationship'
    ELSE 'other' END
  WHERE "area" = 'personal';--> statement-breakpoint
UPDATE "roadmaps" SET "area" = 'other' WHERE "area" NOT IN ('career', 'health', 'money', 'relationship', 'other');--> statement-breakpoint
UPDATE "year_plans" SET "area" = 'career' WHERE "area" IN ('work', 'learning');--> statement-breakpoint
UPDATE "year_plans" SET "area" = 'other' WHERE "area" NOT IN ('career', 'health', 'money', 'relationship', 'other');
