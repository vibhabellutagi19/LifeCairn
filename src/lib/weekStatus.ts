// Shared by server and client: no database imports here.

/**
 * How a main goal's habit stands this week:
 * - kept: the minimum is reached
 * - on track: still reachable with a day to spare
 * - every day: reachable only by doing it every remaining day
 * - missed: no longer reachable this week
 */
export type WeekStatus = "kept" | "on track" | "every day" | "missed";

/** Where a habit stands against its weekly minimum, given this week's done days. */
export function weekStatus(daysPerWeek: number, doneDays: string[], week: string[], today: string): WeekStatus {
  const done = doneDays.length;
  if (done >= daysPerWeek) return "kept";
  // Days still open: today (if not done yet) and every later day of the week.
  const open = week.filter((d) => d > today || (d === today && !doneDays.includes(d))).length;
  const need = daysPerWeek - done;
  if (need > open) return "missed";
  return need === open ? "every day" : "on track";
}
