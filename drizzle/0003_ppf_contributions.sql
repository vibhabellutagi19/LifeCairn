ALTER TYPE "public"."finance_account_type" ADD VALUE 'ppf';--> statement-breakpoint
ALTER TABLE "finance_accounts" ADD COLUMN "contribution_amount" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "finance_accounts" ADD COLUMN "contribution_start" date;