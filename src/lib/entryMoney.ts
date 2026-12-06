import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userSettings } from "@/db/schema";

// Not a server action: callers pass a userId they already checked.

export type EntryMoney = { amount: string; currency: "INR" | "EUR"; originalAmount: string | null };

/** The user's saved ₹ per € (set on the Wealth page), or null. */
export async function eurToInrRate(userId: string) {
  const settings = await db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) });
  const rate = settings?.eurToInr ? Number(settings.eurToInr) : NaN;
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

/**
 * What a finance entry stores for an amount typed in INR or EUR: `amount` is
 * always INR, so every total keeps adding one column. A EUR amount is converted
 * at the user's saved rate and keeps that value afterwards.
 */
export async function entryMoney(
  userId: string,
  typed: number,
  currencyRaw: unknown
): Promise<{ ok: true; money: EntryMoney } | { ok: false; error: string }> {
  const currency = String(currencyRaw || "INR");
  if (currency === "INR") return { ok: true, money: { amount: typed.toFixed(2), currency, originalAmount: null } };
  if (currency !== "EUR") return { ok: false, error: "Pick INR or EUR." };
  const rate = await eurToInrRate(userId);
  if (rate === null) return { ok: false, error: "Set your EUR→INR rate on the Wealth page first." };
  return { ok: true, money: { amount: (typed * rate).toFixed(2), currency, originalAmount: typed.toFixed(2) } };
}
