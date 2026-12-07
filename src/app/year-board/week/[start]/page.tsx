import { notFound, redirect } from "next/navigation";
import { and, asc, eq, gte, inArray, isNull, lte, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { habitLogs, habits, projectTasks, projects, roadmaps, tasks, weekFocus, yearPlans } from "@/db/schema";
import { getDisabledModules, requireModule } from "@/lib/moduleSettings";
import { shiftDateISO, todayISO, weekRangeISO } from "@/lib/dates";
import { loadGoalsBetween } from "@/lib/mainGoals";
import { isMonday, isoWeekOf, weekDays } from "@/lib/yearBoard";
import { WeekPlanner, type PlanItem } from "@/components/WeekPlanner";

export const dynamic = "force-dynamic";

/** One week, planned: goals on top, a box to add anything, seven days of tasks, events and habit ticks. */
export default async function WeekPage({ params }: { params: Promise<{ start: string }> }) {
  const userId = await requireModule("review");
  const { start } = await params;
  if (start === "this") redirect(`/year-board/week/${weekRangeISO(todayISO()).start}`);
  if (!isMonday(start)) notFound();
  const days = weekDays(start);
  const end = days[6];
  const today = todayISO();
  const disabled = await getDisabledModules(userId);
  const habitsOn = !disabled.includes("habits");
  const projectsOn = !disabled.includes("projects");

  const goals = await loadGoalsBetween(userId, start, end);
  const goalIds = goals.map((g) => g.id);

  const [allGoals, dailyTasks, projectWork, events, focusRow, activeHabits, logs] = await Promise.all([
    db
      .select({ id: roadmaps.id, title: roadmaps.title, area: roadmaps.area })
      .from(roadmaps)
      .where(eq(roadmaps.userId, userId)),
    db
      .select({ id: tasks.id, title: tasks.title, date: tasks.date, completed: tasks.completed, roadmapId: tasks.roadmapId })
      .from(tasks)
      .where(
        and(
          eq(tasks.userId, userId),
          or(and(gte(tasks.date, start), lte(tasks.date, end)), and(isNull(tasks.date), eq(tasks.completed, false)))
        )
      )
      .orderBy(asc(tasks.sortOrder), asc(tasks.id)),
    projectsOn
      ? db
          .select({
            id: projectTasks.id,
            title: projectTasks.title,
            status: projectTasks.status,
            startDate: projectTasks.startDate,
            dueDate: projectTasks.dueDate,
            project: projects.name,
            projectId: projects.id,
            roadmapId: projects.roadmapId,
          })
          .from(projectTasks)
          .innerJoin(projects, and(eq(projects.id, projectTasks.projectId), eq(projects.userId, userId)))
          .where(
            and(
              eq(projectTasks.userId, userId),
              ne(projectTasks.status, "backlog"),
              or(
                // On a day this week: its due day, or its start when it has no due day.
                and(gte(projectTasks.dueDate, start), lte(projectTasks.dueDate, end)),
                and(isNull(projectTasks.dueDate), gte(projectTasks.startDate, start), lte(projectTasks.startDate, end)),
                // Unplanned: no dates, still open, in a project serving a goal that runs this week.
                goalIds.length
                  ? and(
                      isNull(projectTasks.dueDate),
                      isNull(projectTasks.startDate),
                      ne(projectTasks.status, "done"),
                      inArray(projects.roadmapId, goalIds)
                    )
                  : undefined
              )
            )
          )
          .orderBy(asc(projectTasks.sortOrder), asc(projectTasks.id))
      : Promise.resolve([]),
    db
      .select({ id: yearPlans.id, title: yearPlans.title, startDate: yearPlans.startDate, endDate: yearPlans.endDate, area: yearPlans.area })
      .from(yearPlans)
      .where(and(eq(yearPlans.userId, userId), lte(yearPlans.startDate, end), gte(yearPlans.endDate, start)))
      .orderBy(asc(yearPlans.startDate), asc(yearPlans.id)),
    db.query.weekFocus.findFirst({ where: and(eq(weekFocus.userId, userId), eq(weekFocus.weekStart, start)) }),
    habitsOn
      ? db
          .select({ id: habits.id, title: habits.title, endDate: habits.endDate, roadmapId: habits.roadmapId, daysPerWeek: habits.daysPerWeek })
          .from(habits)
          .where(and(eq(habits.userId, userId), eq(habits.active, true), or(isNull(habits.endDate), gte(habits.endDate, start))))
          .orderBy(asc(habits.sortOrder), asc(habits.id))
      : Promise.resolve([]),
    habitsOn
      ? db
          .select({ habitId: habitLogs.habitId, date: habitLogs.date })
          .from(habitLogs)
          .where(and(eq(habitLogs.userId, userId), gte(habitLogs.date, start), lte(habitLogs.date, end)))
      : Promise.resolve([]),
  ]);

  const goalById = new Map(allGoals.map((g) => [g.id, g]));
  const items: PlanItem[] = [
    ...dailyTasks.map((t) => {
      const goal = t.roadmapId ? goalById.get(t.roadmapId) : undefined;
      return {
        key: `task:${t.id}`,
        kind: "task" as const,
        id: t.id,
        title: t.title,
        date: t.date,
        done: t.completed,
        label: goal?.title ?? null,
        area: goal?.area ?? null,
        href: null,
      };
    }),
    ...projectWork.map((t) => {
      const goal = t.roadmapId ? goalById.get(t.roadmapId) : undefined;
      return {
        key: `project:${t.id}`,
        kind: "project" as const,
        id: t.id,
        title: t.title,
        date: t.dueDate ?? t.startDate,
        done: t.status === "done",
        label: t.project,
        area: goal?.area ?? null,
        href: `/projects/${t.projectId}`,
      };
    }),
  ];

  const week = isoWeekOf(start);
  return (
    <WeekPlanner
      start={start}
      days={days}
      today={today}
      weekNumber={week.number}
      weekYear={week.year}
      month={week.month}
      prevStart={shiftDateISO(start, -7)}
      nextStart={shiftDateISO(start, 7)}
      focus={focusRow?.focus ?? ""}
      goals={goals}
      items={items}
      events={events}
      habits={activeHabits}
      habitLogs={logs.map((l) => `${l.habitId}:${l.date}`)}
      habitsOn={habitsOn}
    />
  );
}
