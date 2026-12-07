import { and, asc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { habitLogs, habits, roadmaps, weekFocus, yearPlans } from "@/db/schema";
import { getDisabledModules, requireModule } from "@/lib/moduleSettings";
import { todayISO } from "@/lib/dates";
import { loadGoalsBetween } from "@/lib/mainGoals";
import { yearWeeks } from "@/lib/yearBoard";
import { YearBoard } from "@/components/YearBoard";

export const dynamic = "force-dynamic";

/** The year on one wall: main goals as bars, then quarters and weeks with events, focus and habit ticks. */
export default async function YearBoardPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const userId = await requireModule("review");
  const today = todayISO();
  const thisYear = Number(today.slice(0, 4));
  const asked = Number((await searchParams).year);
  const year = Number.isInteger(asked) && asked >= 2000 && asked <= 2100 ? asked : thisYear;

  const weeks = yearWeeks(year);
  const from = weeks[0].days[0];
  const to = weeks[weeks.length - 1].days[6];
  const habitsOn = !(await getDisabledModules(userId)).includes("habits");

  const [plans, goals, goalOptions, focus, activeHabits, logs] = await Promise.all([
    db
      .select({
        id: yearPlans.id,
        title: yearPlans.title,
        startDate: yearPlans.startDate,
        endDate: yearPlans.endDate,
        area: yearPlans.area,
      })
      .from(yearPlans)
      .where(and(eq(yearPlans.userId, userId), lte(yearPlans.startDate, to), gte(yearPlans.endDate, from)))
      .orderBy(asc(yearPlans.startDate), asc(yearPlans.id)),
    loadGoalsBetween(userId, `${year}-01-01`, `${year}-12-31`),
    db
      .select({ id: roadmaps.id, title: roadmaps.title })
      .from(roadmaps)
      .where(and(eq(roadmaps.userId, userId), eq(roadmaps.main, false)))
      .orderBy(asc(roadmaps.sortOrder), asc(roadmaps.id)),
    db
      .select({ weekStart: weekFocus.weekStart, focus: weekFocus.focus })
      .from(weekFocus)
      .where(and(eq(weekFocus.userId, userId), gte(weekFocus.weekStart, from), lte(weekFocus.weekStart, to))),
    habitsOn
      ? db
          .select({ id: habits.id, title: habits.title, endDate: habits.endDate })
          .from(habits)
          .where(and(eq(habits.userId, userId), eq(habits.active, true)))
          .orderBy(asc(habits.sortOrder), asc(habits.id))
      : Promise.resolve([]),
    habitsOn
      ? db
          .select({ habitId: habitLogs.habitId, date: habitLogs.date })
          .from(habitLogs)
          .where(and(eq(habitLogs.userId, userId), gte(habitLogs.date, from), lte(habitLogs.date, to)))
      : Promise.resolve([]),
  ]);

  return (
    <YearBoard
      year={year}
      today={today}
      weeks={weeks}
      plans={plans}
      goals={goals}
      goalOptions={goalOptions}
      habitsOn={habitsOn}
      weekFocus={Object.fromEntries(focus.map((f) => [f.weekStart, f.focus]))}
      habits={activeHabits}
      habitLogs={logs.map((log) => `${log.habitId}:${log.date}`)}
    />
  );
}
