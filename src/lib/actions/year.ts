"use server";

import { revalidatePath } from "next/cache";
import { and, eq, gte, isNull, lte, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { habits, projectTasks, roadmaps, tasks, weekFocus, yearPlans } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import { ownsRow } from "@/lib/ownership";
import { isISODate, todayISO } from "@/lib/dates";
import { formatDateShort } from "@/lib/format";
import { resolveTag } from "@/lib/mainGoals";
import { parsePlanLine } from "@/lib/telegram/parse";
import { DEFAULT_AREA, MAX_ACTIVE_GOALS, isArea, isMonday } from "@/lib/yearBoard";
import type { ActionResult } from "@/lib/actions/finance";

// The board, its week pages and the recap (one layout), plus every page that shows goals or tasks.
function revalidateAll() {
  revalidatePath("/year-board", "layout");
  revalidatePath("/");
}

function revalidateGoals() {
  revalidateAll();
  revalidatePath("/habits");
  revalidatePath("/roadmaps");
}

const isWeeklyMin = (n: number) => [5, 6, 7].includes(n);

/* ------------------------------------------------------------------ */
/* Main goals                                                          */
/* ------------------------------------------------------------------ */

/**
 * Creates a main goal (or puts an existing goal on the board): a name, an
 * area, start and end dates, and optionally the habit that drives it.
 * At most three main goals may overlap.
 */
export async function saveMainGoal(formData: FormData): Promise<ActionResult> {
  const userId = await requireUserId();
  const startDate = String(formData.get("startDate") || "");
  const endDate = String(formData.get("endDate") || "");
  if (!isISODate(startDate) || !isISODate(endDate)) return { ok: false, error: "Pick when it starts and ends." };
  if (endDate < startDate) return { ok: false, error: "It ends before it starts." };
  const areaRaw = String(formData.get("area") || DEFAULT_AREA);
  const area = isArea(areaRaw) ? areaRaw : DEFAULT_AREA;

  const goalRaw = String(formData.get("goalId") || "");
  const existingId = goalRaw && goalRaw !== "new" ? Number(goalRaw) : null;
  if (existingId !== null && !(await ownsRow(roadmaps, existingId, userId))) return { ok: false, error: "Pick one of your goals." };
  const title = String(formData.get("title") || "").trim().slice(0, 200);
  if (existingId === null && !title) return { ok: false, error: "Name the goal." };

  const overlapping = await db
    .select({ id: roadmaps.id, title: roadmaps.title })
    .from(roadmaps)
    .where(
      and(
        eq(roadmaps.userId, userId),
        eq(roadmaps.main, true),
        existingId !== null ? ne(roadmaps.id, existingId) : undefined,
        or(isNull(roadmaps.startDate), lte(roadmaps.startDate, endDate)),
        or(isNull(roadmaps.endDate), gte(roadmaps.endDate, startDate))
      )
    );
  if (overlapping.length >= MAX_ACTIVE_GOALS) {
    return {
      ok: false,
      error: `${overlapping.map((g) => g.title).join(", ")} already run then. ${MAX_ACTIVE_GOALS} at once is the most: end one first or pick other dates.`,
    };
  }

  let goalId: number;
  if (existingId !== null) {
    await db
      .update(roadmaps)
      .set({ main: true, area, startDate, endDate, ...(title ? { title } : {}) })
      .where(and(eq(roadmaps.id, existingId), eq(roadmaps.userId, userId)));
    goalId = existingId;
  } else {
    const [row] = await db
      .insert(roadmaps)
      .values({ userId, title, area, startDate, endDate, main: true })
      .returning({ id: roadmaps.id });
    goalId = row.id;
  }

  const linked = await linkHabitTo(userId, goalId, formData);
  if (!linked.ok) return linked;
  revalidateGoals();
  return { ok: true };
}

/** Links a habit (existing, or new by name) to a goal with a weekly minimum. */
async function linkHabitTo(userId: string, goalId: number, formData: FormData): Promise<ActionResult> {
  const habitRaw = String(formData.get("habitId") || "");
  if (!habitRaw) return { ok: true };
  const daysPerWeek = Number(formData.get("daysPerWeek") || 5);
  if (!isWeeklyMin(daysPerWeek)) return { ok: false, error: "Pick 5, 6 or 7 days a week." };
  if (habitRaw === "new") {
    const newHabit = String(formData.get("newHabit") || "").trim().slice(0, 200);
    if (!newHabit) return { ok: false, error: "Name the habit." };
    await db.insert(habits).values({ userId, title: newHabit, roadmapId: goalId, daysPerWeek });
    return { ok: true };
  }
  const habitId = Number(habitRaw);
  if (!(await ownsRow(habits, habitId, userId))) return { ok: false, error: "Pick one of your habits." };
  await db
    .update(habits)
    .set({ roadmapId: goalId, daysPerWeek })
    .where(and(eq(habits.id, habitId), eq(habits.userId, userId)));
  return { ok: true };
}

/** Adds a habit to a main goal. */
export async function addGoalHabit(goalId: number, formData: FormData): Promise<ActionResult> {
  const userId = await requireUserId();
  if (!(await ownsRow(roadmaps, goalId, userId))) return { ok: false, error: "Unknown goal." };
  const result = await linkHabitTo(userId, goalId, formData);
  if (result.ok) revalidateGoals();
  return result;
}

export async function setHabitWeeklyMin(habitId: number, daysPerWeek: number) {
  const userId = await requireUserId();
  if (!isWeeklyMin(daysPerWeek)) return;
  await db.update(habits).set({ daysPerWeek }).where(and(eq(habits.id, habitId), eq(habits.userId, userId)));
  revalidateGoals();
}

/** Unhooks a habit from its goal; the habit and its history stay. */
export async function unlinkGoalHabit(habitId: number) {
  const userId = await requireUserId();
  await db
    .update(habits)
    .set({ roadmapId: null, daysPerWeek: null })
    .where(and(eq(habits.id, habitId), eq(habits.userId, userId)));
  revalidateGoals();
}

/** Takes a goal off the board; the goal, its habits and its work stay. */
export async function removeMainGoal(goalId: number) {
  const userId = await requireUserId();
  await db.update(roadmaps).set({ main: false }).where(and(eq(roadmaps.id, goalId), eq(roadmaps.userId, userId)));
  revalidateGoals();
}

/* ------------------------------------------------------------------ */
/* The week planner                                                    */
/* ------------------------------------------------------------------ */

/** Saves the focus line of the week starting on `weekStart` (a Monday); blank removes it. */
export async function setWeekFocus(weekStart: string, focus: string): Promise<ActionResult> {
  const userId = await requireUserId();
  if (!isMonday(weekStart)) return { ok: false, error: "Unknown week." };
  const text = focus.trim().slice(0, 200);
  if (!text) {
    await db.delete(weekFocus).where(and(eq(weekFocus.userId, userId), eq(weekFocus.weekStart, weekStart)));
  } else {
    await db
      .insert(weekFocus)
      .values({ userId, weekStart, focus: text })
      .onConflictDoUpdate({
        target: [weekFocus.userId, weekFocus.weekStart],
        set: { focus: text, updatedAt: new Date() },
      });
  }
  revalidateAll();
  return { ok: true };
}

export type PlanLineResult = { ok: true; added: string } | { ok: false; error: string };

/**
 * The planner's one box. "goa trip 24-27 dec" makes an event; anything else a
 * task, on the day it names or unplanned. "#word" files it under a running
 * goal or a project (a project task then), like Telegram's /add.
 */
export async function addPlanLine(text: string, weekStart: string): Promise<PlanLineResult> {
  const userId = await requireUserId();
  const today = todayISO();
  const entry = parsePlanLine(text.slice(0, 400), today, isMonday(weekStart) ? weekStart : undefined);
  if (!entry) return { ok: false, error: "Type what it is, e.g. “call mom tue”." };
  const tagged = entry.tag ? await resolveTag(userId, entry.tag, entry.kind === "event" ? entry.start : entry.date ?? today) : null;
  const unknown = entry.tag && !tagged ? ` (nothing matches #${entry.tag})` : "";

  if (entry.kind === "event") {
    await db.insert(yearPlans).values({ userId, title: entry.title.slice(0, 200), startDate: entry.start, endDate: entry.end, area: DEFAULT_AREA });
    revalidateAll();
    const days = entry.start === entry.end ? formatDateShort(entry.start) : `${formatDateShort(entry.start)} – ${formatDateShort(entry.end)}`;
    return { ok: true, added: `📌 ${entry.title} · ${days}${unknown}` };
  }

  const when = entry.date ? formatDateShort(entry.date) : "Unplanned";
  if (tagged?.project) {
    await db.insert(projectTasks).values({
      userId,
      projectId: tagged.project.id,
      title: entry.title,
      dueDate: entry.date,
    });
    revalidatePath(`/projects/${tagged.project.id}`);
    revalidatePath(`/projects/${tagged.project.id}/tasks`, "layout");
    revalidatePath("/projects");
    revalidateAll();
    return { ok: true, added: `☐ ${entry.title} · ${tagged.project.name} · ${when}` };
  }
  await db.insert(tasks).values({ userId, title: entry.title, date: entry.date, roadmapId: tagged?.goal?.id ?? null });
  revalidateAll();
  return { ok: true, added: `☐ ${entry.title}${tagged?.goal ? ` · ${tagged.goal.title}` : ""} · ${when}${unknown}` };
}

export type PlanItemKind = "task" | "project";

/** Puts a task on a day, or back on the Unplanned pile (null). */
export async function movePlanItem(kind: PlanItemKind, id: number, date: string | null) {
  const userId = await requireUserId();
  if (date !== null && !isISODate(date)) return;
  if (kind === "task") {
    await db.update(tasks).set({ date }).where(and(eq(tasks.id, id), eq(tasks.userId, userId)));
  } else {
    const row = await db.query.projectTasks.findFirst({ where: and(eq(projectTasks.id, id), eq(projectTasks.userId, userId)) });
    if (!row) return;
    // A project task sits on its due day; keep its start no later than that.
    const startDate = date === null ? null : row.startDate && row.startDate > date ? date : row.startDate;
    await db.update(projectTasks).set({ dueDate: date, startDate }).where(and(eq(projectTasks.id, id), eq(projectTasks.userId, userId)));
    revalidatePath(`/projects/${row.projectId}`);
    revalidatePath(`/projects/${row.projectId}/tasks`, "layout");
  }
  revalidateAll();
}

export async function setPlanItemDone(kind: PlanItemKind, id: number, done: boolean) {
  const userId = await requireUserId();
  if (kind === "task") {
    await db.update(tasks).set({ completed: done }).where(and(eq(tasks.id, id), eq(tasks.userId, userId)));
  } else {
    const [row] = await db
      .update(projectTasks)
      .set({ status: done ? "done" : "not_started" })
      .where(and(eq(projectTasks.id, id), eq(projectTasks.userId, userId)))
      .returning({ projectId: projectTasks.projectId });
    if (row) {
      revalidatePath(`/projects/${row.projectId}`);
      revalidatePath(`/projects/${row.projectId}/tasks`, "layout");
      revalidatePath("/projects");
    }
  }
  revalidateAll();
}

/** Deletes a daily task (project tasks are deleted from their project). */
export async function deletePlanTask(id: number) {
  const userId = await requireUserId();
  await db.delete(tasks).where(and(eq(tasks.id, id), eq(tasks.userId, userId)));
  revalidateAll();
}

/* ------------------------------------------------------------------ */
/* Events (plans on the board)                                         */
/* ------------------------------------------------------------------ */

export async function createYearPlan(formData: FormData): Promise<ActionResult> {
  const userId = await requireUserId();
  const title = String(formData.get("title") || "").trim().slice(0, 200);
  if (!title) return { ok: false, error: "Give the plan a name." };
  const startDate = String(formData.get("startDate") || "");
  const endRaw = String(formData.get("endDate") || "") || startDate;
  if (!isISODate(startDate) || !isISODate(endRaw)) return { ok: false, error: "Pick a day." };
  const [from, to] = endRaw < startDate ? [endRaw, startDate] : [startDate, endRaw];
  const areaRaw = String(formData.get("area") || DEFAULT_AREA);
  await db.insert(yearPlans).values({
    userId,
    title,
    startDate: from,
    endDate: to,
    area: isArea(areaRaw) ? areaRaw : DEFAULT_AREA,
  });
  revalidateAll();
  return { ok: true };
}

export async function setYearPlanArea(id: number, area: string) {
  const userId = await requireUserId();
  if (!isArea(area)) return;
  await db.update(yearPlans).set({ area }).where(and(eq(yearPlans.id, id), eq(yearPlans.userId, userId)));
  revalidateAll();
}

export async function deleteYearPlan(id: number) {
  const userId = await requireUserId();
  await db.delete(yearPlans).where(and(eq(yearPlans.id, id), eq(yearPlans.userId, userId)));
  revalidateAll();
}

