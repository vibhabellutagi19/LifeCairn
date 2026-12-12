import { cache } from "react";
import { eq, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { financeEntries, userSettings } from "@/db/schema";
import { INR_VIEW, type MoneyView } from "@/lib/format";

// Not a server action: callers pass a userId they already checked.

/**
 * The currency this user sees money in (the ₹/€ switch), with their saved
 * rate. EUR without a saved rate falls back to INR, so a EUR view always has
 * a rate to convert with. Read once per request.
 */
export const moneyView = cache(async (userId: string): Promise<MoneyView> => {
  const settings = await db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) });
  const rate = settings?.eurToInr ? Number(settings.eurToInr) : NaN;
  const eurToInr = Number.isFinite(rate) && rate > 0 ? rate : null;
  if (settings?.displayCurrency === "EUR" && eurToInr) return { currency: "EUR", eurToInr };
  return { ...INR_VIEW, eurToInr };
});

/**
 * SQL for a finance entry's amount in the shown currency, to sum in queries:
 * the same rule as entryShown() in src/lib/format.ts.
 */
export function entryShownSql(view: MoneyView): SQL<string> {
  if (view.currency !== "EUR" || !view.eurToInr) return sql<string>`${financeEntries.amount}`;
  return sql<string>`case when ${financeEntries.currency} = 'EUR' and ${financeEntries.originalAmount} is not null
    then ${financeEntries.originalAmount} else ${financeEntries.amount} / ${String(view.eurToInr)}::numeric end`;
}
