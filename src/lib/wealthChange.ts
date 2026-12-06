import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { financeSnapshotItems, financeSnapshots } from "@/db/schema";

// Not a server action: callers pass a userId they already checked.

/**
 * How net worth moved between the last two monthly snapshots, in INR (EUR at
 * the given rate; with no rate, EUR savings are left out). Null until there
 * are two snapshots. The Wealth page shows the same change.
 */
export async function netWorthChange(userId: string, eurToInr: number | null) {
  const lastTwo = await db
    .select({ id: financeSnapshots.id, month: financeSnapshots.month })
    .from(financeSnapshots)
    .where(eq(financeSnapshots.userId, userId))
    .orderBy(desc(financeSnapshots.month))
    .limit(2);
  if (lastTwo.length < 2) return null;
  const items = await db
    .select({
      snapshotId: financeSnapshotItems.snapshotId,
      currentValue: financeSnapshotItems.currentValue,
      currency: financeSnapshotItems.currency,
    })
    .from(financeSnapshotItems)
    .where(
      and(
        eq(financeSnapshotItems.userId, userId),
        inArray(
          financeSnapshotItems.snapshotId,
          lastTwo.map((s) => s.id)
        )
      )
    );
  const worth = (snapshotId: number) =>
    items
      .filter((item) => item.snapshotId === snapshotId)
      .reduce((sum, item) => {
        const rate = item.currency === "EUR" ? eurToInr : 1;
        return rate === null ? sum : sum + Number(item.currentValue) * rate;
      }, 0);
  const [latest, previous] = lastTwo;
  return { amount: worth(latest.id) - worth(previous.id), since: previous.month };
}
