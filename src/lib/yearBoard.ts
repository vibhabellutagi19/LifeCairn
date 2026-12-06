import { addDays, getISOWeeksInYear, startOfISOWeek } from "date-fns";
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

/** A quarter has at most three main goals. */
export const MAX_QUARTER_GOALS = 3;

export function quarterKey(year: number, quarter: number) {
  return `${year}-Q${quarter}`;
}

/** "2026-Q4" for a yyyy-MM-dd date. */
export function quarterOf(dateISO: string) {
  return quarterKey(Number(dateISO.slice(0, 4)), Math.floor((Number(dateISO.slice(5, 7)) - 1) / 3) + 1);
}

export function isQuarterKey(value: string) {
  return /^\d{4}-Q[1-4]$/.test(value);
}
