import { and, asc, eq, gte, like, lte } from "drizzle-orm";
import { db } from "@/db";
import { habitLogs, habits, quarterGoals, roadmaps, weekFocus, yearPlans } from "@/db/schema";
import { getDisabledModules, requireModule } from "@/lib/moduleSettings";
import { todayISO } from "@/lib/dates";
import { yearWeeks } from "@/lib/yearBoard";
import { YearBoard } from "@/components/YearBoard";

export const dynamic = "force-dynamic";

/** The year on one wall: quarters, weeks, plans, each week's focus and habit ticks. */
export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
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
    db
      .select({
        id: quarterGoals.id,
        quarter: quarterGoals.quarter,
        roadmapId: quarterGoals.roadmapId,
        title: roadmaps.title,
        habitId: quarterGoals.habitId,
        habitTitle: habits.title,
        daysPerWeek: quarterGoals.daysPerWeek,
      })
      .from(quarterGoals)
      .innerJoin(roadmaps, and(eq(roadmaps.id, quarterGoals.roadmapId), eq(roadmaps.userId, userId)))
      .leftJoin(habits, and(eq(habits.id, quarterGoals.habitId), eq(habits.userId, userId)))
      .where(and(eq(quarterGoals.userId, userId), like(quarterGoals.quarter, `${year}-Q%`)))
      .orderBy(asc(quarterGoals.sortOrder), asc(quarterGoals.id)),
    db
      .select({ id: roadmaps.id, title: roadmaps.title })
      .from(roadmaps)
      .where(eq(roadmaps.userId, userId))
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
      mainGoals={goals}
      goalOptions={goalOptions}
      habitsOn={habitsOn}
      weekFocus={Object.fromEntries(focus.map((f) => [f.weekStart, f.focus]))}
      habits={activeHabits}
      habitLogs={logs.map((log) => `${log.habitId}:${log.date}`)}
    />
  );
}
