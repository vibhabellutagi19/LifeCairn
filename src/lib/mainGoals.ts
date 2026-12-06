import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { habitLogs, habits, projectTasks, projects, quarterGoals, roadmaps, tasks } from "@/db/schema";
import { weekRangeISO } from "@/lib/dates";
import { isActiveOnDate } from "@/lib/focusNext";
import { isOpenTask } from "@/lib/taskStatus";
import { quarterOf } from "@/lib/yearBoard";
import { weekStatus, type WeekStatus } from "@/lib/weekStatus";

// Not a server action: callers pass a userId they already checked.

export type MainGoal = {
  id: number;
  roadmapId: number;
  title: string;
  habitId: number | null;
  habitTitle: string | null;
  daysPerWeek: number;
  weekDone: number;
  doneToday: boolean;
  status: WeekStatus | null;
  /** Open work linked to the goal that is on today: daily tasks and project tasks. */
  workToday: string[];
};

/** The quarter's main goals (in order) with this week's progress and today's linked work. */
export async function loadMainGoals(userId: string, today: string): Promise<MainGoal[]> {
  const rows = await db
    .select({
      id: quarterGoals.id,
      roadmapId: quarterGoals.roadmapId,
      title: roadmaps.title,
      habitId: quarterGoals.habitId,
      habitTitle: habits.title,
      daysPerWeek: quarterGoals.daysPerWeek,
    })
    .from(quarterGoals)
    .innerJoin(roadmaps, and(eq(roadmaps.id, quarterGoals.roadmapId), eq(roadmaps.userId, userId)))
    .leftJoin(habits, and(eq(habits.id, quarterGoals.habitId), eq(habits.userId, userId)))
    .where(and(eq(quarterGoals.userId, userId), eq(quarterGoals.quarter, quarterOf(today))))
    .orderBy(asc(quarterGoals.sortOrder), asc(quarterGoals.id));
  if (rows.length === 0) return [];

  const week = weekRangeISO(today);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${week.start}T00:00:00`);
    d.setDate(d.getDate() + i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const habitIds = rows.flatMap((r) => (r.habitId ? [r.habitId] : []));
  const goalIds = rows.map((r) => r.roadmapId);

  const [logs, dailyTasks, goalProjectTasks] = await Promise.all([
    habitIds.length
      ? db
          .select({ habitId: habitLogs.habitId, date: habitLogs.date })
          .from(habitLogs)
          .where(
            and(
              eq(habitLogs.userId, userId),
              inArray(habitLogs.habitId, habitIds),
              gte(habitLogs.date, week.start),
              lte(habitLogs.date, week.end)
            )
          )
      : Promise.resolve([]),
    db
      .select({ title: tasks.title, roadmapId: tasks.roadmapId })
      .from(tasks)
      .where(
        and(eq(tasks.userId, userId), eq(tasks.date, today), eq(tasks.completed, false), inArray(tasks.roadmapId, goalIds))
      ),
    db
      .select({
        title: projectTasks.title,
        status: projectTasks.status,
        startDate: projectTasks.startDate,
        dueDate: projectTasks.dueDate,
        roadmapId: projects.roadmapId,
      })
      .from(projectTasks)
      .innerJoin(projects, and(eq(projects.id, projectTasks.projectId), eq(projects.userId, userId)))
      .where(and(eq(projectTasks.userId, userId), inArray(projects.roadmapId, goalIds))),
  ]);

  return rows.map((row) => {
    const doneDays = logs.filter((l) => l.habitId === row.habitId).map((l) => l.date);
    const work = [
      ...dailyTasks.filter((t) => t.roadmapId === row.roadmapId).map((t) => t.title),
      ...goalProjectTasks
        .filter(
          (t) =>
            t.roadmapId === row.roadmapId &&
            isOpenTask(t.status) &&
            (isActiveOnDate(t, today) || (t.dueDate !== null && t.dueDate < today))
        )
        .map((t) => t.title),
    ];
    return {
      ...row,
      weekDone: doneDays.length,
      doneToday: doneDays.includes(today),
      status: row.habitId ? weekStatus(row.daysPerWeek, doneDays, weekDays, today) : null,
      workToday: work,
    };
  });
}
