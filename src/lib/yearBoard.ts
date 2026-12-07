import { addDays, getISOWeek, getISOWeeksInYear, startOfISOWeek } from "date-fns";
import { toISO } from "@/lib/dates";

/** Areas a plan belongs to; the colour shows on the board. */
export const AREAS = [
  { key: "work", label: "Work", color: "var(--blue)" },
  { key: "learning", label: "Learning", color: "var(--orange)" },
  { key: "health", label: "Health", color: "var(--green)" },
  { key: "travel", label: "Travel", color: "var(--yellow)" },
  { key: "personal", label: "Personal", color: "var(--pink)" },
] as const;

export type AreaKey = (typeof AREAS)[number]["key"];

export function isArea(value: string): value is AreaKey {
  return AREAS.some((area) => area.key === value);
}

export function areaOf(key: string) {
  return AREAS.find((area) => area.key === key) ?? AREAS[AREAS.length - 1];
}

export type BoardWeek = {
  /** ISO week number, 1–53. */
  number: number;
  /** Monday … Sunday, yyyy-MM-dd. */
  days: string[];
  /** 0–11: the month holding the week's Thursday, so every week sits in one month. */
  month: number;
};

/** The year's ISO weeks: W1 holds the first Thursday, so it can start in late December. */
export function yearWeeks(year: number): BoardWeek[] {
  const first = startOfISOWeek(new Date(year, 0, 4));
  return Array.from({ length: getISOWeeksInYear(new Date(year, 0, 4)) }, (_, i) => {
    const monday = addDays(first, i * 7);
    return {
      number: i + 1,
      days: Array.from({ length: 7 }, (_, d) => toISO(addDays(monday, d))),
      month: addDays(monday, 3).getMonth(),
    };
  });
}

/** At most three main goals run at the same time. */
export const MAX_ACTIVE_GOALS = 3;

/** Monday … Sunday of the week starting on `monday` (yyyy-MM-dd). */
export function weekDays(monday: string) {
  const start = new Date(`${monday}T00:00:00`);
  return Array.from({ length: 7 }, (_, d) => toISO(addDays(start, d)));
}

export function isMonday(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00`).getDay() === 1;
}

/** The ISO week number and its year for a yyyy-MM-dd date (W1 holds the first Thursday). */
export function isoWeekOf(dateISO: string) {
  const thursday = addDays(startOfISOWeek(new Date(`${dateISO}T00:00:00`)), 3);
  return { year: thursday.getFullYear(), number: getISOWeek(thursday), month: thursday.getMonth() };
}
