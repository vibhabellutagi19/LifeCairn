import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { financeEntries, financeRecurring } from "@/db/schema";

// Not a server action: callers pass a userId they already checked.

const norm = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * "Rent" matches "rent", "Rent Dec" and "flat rent" (whole words, so not
 * "Parent gift"); a name shorter than 3 letters only matches exactly.
 */
export function sameRegular(regular: string, typed: string) {
  const a = norm(regular);
  const b = norm(typed);
  if (a === b) return true;
  return a.length >= 3 && ` ${b} `.includes(` ${a} `);
}

type Draft = { type: "income" | "expense"; source: string; date: string };

/**
 * For entries logged by hand: the regular each one pays, if a regular of the
 * same type has a matching name and isn't already paid that month. The entry
 * then ticks it off, so "Regulars still due" doesn't count it twice. One
 * regular is matched to at most one entry a month.
 */
export async function matchRegulars(userId: string, drafts: Draft[]): Promise<(number | null)[]> {
  if (drafts.length === 0) return [];
  const regulars = await db.select().from(financeRecurring).where(eq(financeRecurring.userId, userId));
  if (regulars.length === 0) return drafts.map(() => null);

  const dates = drafts.map((d) => d.date).sort();
  const linked = await db
    .select({ recurringId: financeEntries.recurringId, date: financeEntries.date })
    .from(financeEntries)
    .where(
      and(
        eq(financeEntries.userId, userId),
        inArray(
          financeEntries.recurringId,
          regulars.map((r) => r.id)
        ),
        gte(financeEntries.date, `${dates[0].slice(0, 7)}-01`),
        lte(financeEntries.date, `${dates[dates.length - 1].slice(0, 7)}-31`)
      )
    );
  const paid = new Set(linked.map((row) => `${row.recurringId}:${row.date.slice(0, 7)}`));

  return drafts.map((draft) => {
    const month = draft.date.slice(0, 7);
    // The longest matching name wins ("Car insurance" over "Car").
    const match = regulars
      .filter((r) => r.type === draft.type && !paid.has(`${r.id}:${month}`) && sameRegular(r.source, draft.source))
      .sort((a, b) => b.source.length - a.source.length)[0];
    if (!match) return null;
    paid.add(`${match.id}:${month}`);
    return match.id;
  });
}
