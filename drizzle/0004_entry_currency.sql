ALTER TABLE "finance_entries" ADD COLUMN "currency" varchar(3) DEFAULT 'INR' NOT NULL;--> statement-breakpoint
ALTER TABLE "finance_entries" ADD COLUMN "original_amount" numeric(14, 2);--> statement-breakpoint
-- Cash flow used to be shown in euros. Everyone who saved a EUR→INR rate had
-- euro entries: mark them EUR, keep the euro figure, and store the INR value at
-- that rate. Users with no saved rate keep their amounts, now as INR.
UPDATE "finance_entries" e SET "currency" = 'EUR', "original_amount" = e."amount", "amount" = round(e."amount" * s."eur_to_inr", 2) FROM "user_settings" s WHERE s."user_id" = e."user_id" AND s."eur_to_inr" IS NOT NULL;--> statement-breakpoint
UPDATE "finance_budgets" b SET "amount" = round(b."amount" * s."eur_to_inr", 2) FROM "user_settings" s WHERE s."user_id" = b."user_id" AND s."eur_to_inr" IS NOT NULL;--> statement-breakpoint
UPDATE "finance_recurring" r SET "amount" = round(r."amount" * s."eur_to_inr", 2) FROM "user_settings" s WHERE s."user_id" = r."user_id" AND s."eur_to_inr" IS NOT NULL;--> statement-breakpoint
UPDATE "finance_targets" t SET "target_amount" = round(t."target_amount" * s."eur_to_inr", 2) FROM "user_settings" s WHERE s."user_id" = t."user_id" AND s."eur_to_inr" IS NOT NULL;
