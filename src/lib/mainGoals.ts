import { and, asc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { db } from "@/db";
import { habitLogs, habits, projectTasks, projects, roadmaps, tasks } from "@/db/schema";
import { weekRangeISO } from "@/lib/dates";
import { isActiveOnDate } from "@/lib/focusNext";
import { isOpenTask } from "@/lib/taskStatus";
import { weekDays } from "@/lib/yearBoard";
import { weekStatus, type WeekStatus } from "@/lib/weekStatus";

// Not a server action: callers pass a userId they already checked.

export type GoalRow = {
  id: number;
  title: string;
  area: string;
  startDate: string | null;
  endDate: string | null;
  /** Habits that drive it, in order. */
  habits: { id: number; title: string; daysPerWeek: number | null; endDate: string | null }[];
};

/** Main goals running at some point between `from` and `to`, with the habits linked to them. */
export async function loadGoalsBetween(userId: string, from: string, to: string): Promise<GoalRow[]> {
  const goals = await db
    .select({
      id: roadmaps.id,
      title: roadmaps.title,
      area: roadmaps.area,
      startDate: roadmaps.startDate,
      endDate: roadmaps.endDate,
    })
    .from(roadmaps)
    .where(
      and(
        eq(roadmaps.userId, userId),
        eq(roadmaps.main, true),
        or(isNull(roadmaps.startDate), lte(roadmaps.startDate, to)),
        or(isNull(roadmaps.endDate), gte(roadmaps.endDate, from))
      )
    )
    .orderBy(asc(roadmaps.startDate), asc(roadmaps.id));
  if (goals.length === 0) return [];
  const linked = await db
    .select({
      id: habits.id,
      title: habits.title,
      daysPerWeek: habits.daysPerWeek,
      endDate: habits.endDate,
      roadmapId: habits.roadmapId,
    })
    .from(habits)
    .where(
      and(
        eq(habits.userId, userId),
        eq(habits.active, true),
        inArray(
          habits.roadmapId,
          goals.map((g) => g.id)
        )
      )
    )
    .orderBy(asc(habits.sortOrder), asc(habits.id));
  return goals.map((goal) => ({
    ...goal,
    habits: linked
      .filter((h) => h.roadmapId === goal.id)
      .map(({ id, title, daysPerWeek, endDate }) => ({ id, title, daysPerWeek, endDate })),
  }));
}

export type GoalHabit = {
  id: number;
  title: string;
  daysPerWeek: number | null;
  weekDone: number;
  doneToday: boolean;
  status: WeekStatus | null;
};

export type MainGoal = {
  id: number;
  title: string;
  area: string;
  startDate: string | null;
  endDate: string | null;
  habits: GoalHabit[];
  /** Open work linked to the goal that is on today: daily tasks and project tasks. */
  workToday: string[];
};

/** The main goals running today, with each habit's week so far and today's linked work. */
export async function loadMainGoals(userId: string, today: string): Promise<MainGoal[]> {
  const goals = await loadGoalsBetween(userId, today, today);
  if (goals.length === 0) return [];

  const week = weekRangeISO(today);
  const days = weekDays(week.start);
  const habitIds = goals.flatMap((g) => g.habits.map((h) => h.id));
  const goalIds = goals.map((g) => g.id);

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
      .where(and(eq(tasks.userId, userId), eq(tasks.date, today), eq(tasks.completed, false), inArray(tasks.roadmapId, goalIds))),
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

  return goals.map((goal) => ({
    id: goal.id,
    title: goal.title,
    area: goal.area,
    startDate: goal.startDate,
    endDate: goal.endDate,
    habits: goal.habits
      .filter((h) => !h.endDate || h.endDate >= today)
      .map((h) => {
        const done = logs.filter((l) => l.habitId === h.id).map((l) => l.date);
        return {
          id: h.id,
          title: h.title,
          daysPerWeek: h.daysPerWeek,
          weekDone: done.length,
          doneToday: done.includes(today),
          status: h.daysPerWeek ? weekStatus(h.daysPerWeek, done, days, today) : null,
        };
      }),
    workToday: [
      ...dailyTasks.filter((t) => t.roadmapId === goal.id).map((t) => t.title),
      ...goalProjectTasks
        .filter(
          (t) =>
            t.roadmapId === goal.id &&
            isOpenTask(t.status) &&
            (isActiveOnDate(t, today) || (t.dueDate !== null && t.dueDate < today))
        )
        .map((t) => t.title),
    ],
  }));
}

/**
 * What a #word names: a main goal running on `date` first, then a project, then
 * any goal with a word starting with it. Projects carry their goal along.
 */
export async function resolveTag(userId: string, tag: string, date: string) {
  const startsWord = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(tag));
  const [goals, ownProjects] = await Promise.all([
    db
      .select({ id: roadmaps.id, title: roadmaps.title, main: roadmaps.main, startDate: roadmaps.startDate, endDate: roadmaps.endDate })
      .from(roadmaps)
      .where(eq(roadmaps.userId, userId)),
    db
      .select({ id: projects.id, name: projects.name, roadmapId: projects.roadmapId })
      .from(projects)
      .where(eq(projects.userId, userId)),
  ]);
  const running = goals.find(
    (g) => g.main && (!g.startDate || g.startDate <= date) && (!g.endDate || g.endDate >= date) && startsWord(g.title)
  );
  if (running) return { goal: { id: running.id, title: running.title }, project: null };
  const project = ownProjects.find((p) => startsWord(p.name));
  if (project) {
    const goal = goals.find((g) => g.id === project.roadmapId);
    return { goal: goal ? { id: goal.id, title: goal.title } : null, project: { id: project.id, name: project.name } };
  }
  const any = goals.find((g) => startsWord(g.title));
  return any ? { goal: { id: any.id, title: any.title }, project: null } : null;
}
