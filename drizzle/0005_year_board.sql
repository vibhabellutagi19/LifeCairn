CREATE TABLE "quarter_goals" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar(64) NOT NULL,
	"quarter" varchar(7) NOT NULL,
	"roadmap_id" integer NOT NULL,
	"habit_id" integer,
	"days_per_week" integer DEFAULT 5 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "quarter_goals_user_id_quarter_roadmap_id_unique" UNIQUE("user_id","quarter","roadmap_id")
);
--> statement-breakpoint
CREATE TABLE "week_focus" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar(64) NOT NULL,
	"week_start" date NOT NULL,
	"focus" varchar(200) NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "week_focus_user_id_week_start_unique" UNIQUE("user_id","week_start")
);
--> statement-breakpoint
CREATE TABLE "year_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar(64) NOT NULL,
	"title" varchar(200) NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"area" varchar(20) DEFAULT 'personal' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "nightly_time" varchar(5);--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "time_zone" varchar(64) DEFAULT 'Europe/Berlin' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "nightly_sent_on" date;--> statement-breakpoint
ALTER TABLE "quarter_goals" ADD CONSTRAINT "quarter_goals_roadmap_id_roadmaps_id_fk" FOREIGN KEY ("roadmap_id") REFERENCES "public"."roadmaps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quarter_goals" ADD CONSTRAINT "quarter_goals_habit_id_habits_id_fk" FOREIGN KEY ("habit_id") REFERENCES "public"."habits"("id") ON DELETE set null ON UPDATE no action;