import { and, asc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { habitLogs, habits, roadmaps, tasks, weekFocus, yearPlans } from "@/db/schema";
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

  // A habit or task counts toward an area through the goal (roadmap) it is linked to.
  const goalOf = (roadmapId: typeof habits.roadmapId | typeof tasks.roadmapId) =>
    and(eq(roadmaps.id, roadmapId), eq(roadmaps.userId, userId));

  const [plans, goals, goalOptions, focus, allHabits, logs, doneTasks] = await Promise.all([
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
      .select({ id: roadmaps.id, title: roadmaps.title, area: roadmaps.area })
      .from(roadmaps)
      .where(and(eq(roadmaps.userId, userId), eq(roadmaps.main, false)))
      .orderBy(asc(roadmaps.sortOrder), asc(roadmaps.id)),
    db
      .select({ weekStart: weekFocus.weekStart, focus: weekFocus.focus })
      .from(weekFocus)
      .where(and(eq(weekFocus.userId, userId), gte(weekFocus.weekStart, from), lte(weekFocus.weekStart, to))),
    habitsOn
      ? db
          .select({ id: habits.id, title: habits.title, endDate: habits.endDate, active: habits.active, area: roadmaps.area })
          .from(habits)
          .leftJoin(roadmaps, goalOf(habits.roadmapId))
          .where(eq(habits.userId, userId))
          .orderBy(asc(habits.sortOrder), asc(habits.id))
      : Promise.resolve([]),
    habitsOn
      ? db
          .select({ habitId: habitLogs.habitId, date: habitLogs.date })
          .from(habitLogs)
          .where(and(eq(habitLogs.userId, userId), gte(habitLogs.date, from), lte(habitLogs.date, to)))
      : Promise.resolve([]),
    db
      .select({ title: tasks.title, date: tasks.date, area: roadmaps.area })
      .from(tasks)
      .innerJoin(roadmaps, goalOf(tasks.roadmapId))
      .where(and(eq(tasks.userId, userId), eq(tasks.completed, true), gte(tasks.date, from), lte(tasks.date, to))),
  ]);

  // Everything done this year, by day: check-ins (archived habits too, so a past
  // year still reads right) and finished tasks, each in its goal's area.
  const habitById = new Map(allHabits.map((h) => [h.id, h]));
  const done = [
    ...logs.flatMap((log) => {
      const habit = habitById.get(log.habitId);
      return habit ? [{ date: log.date, title: habit.title, area: habit.area, kind: "habit" as const }] : [];
    }),
    ...doneTasks.flatMap((t) => (t.date ? [{ date: t.date, title: t.title, area: t.area, kind: "task" as const }] : [])),
  ];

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
      habits={allHabits.filter((h) => h.active).map(({ id, title, endDate }) => ({ id, title, endDate }))}
      habitLogs={logs.map((log) => `${log.habitId}:${log.date}`)}
      done={done}
    />
  );
}
