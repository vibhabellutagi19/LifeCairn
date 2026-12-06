"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { habits, quarterGoals, roadmaps, weekFocus, yearPlans } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import { ownsRow } from "@/lib/ownership";
import { isISODate } from "@/lib/dates";
import { MAX_QUARTER_GOALS, isArea, isQuarterKey } from "@/lib/yearBoard";
import type { ActionResult } from "@/lib/actions/finance";

function revalidateAll() {
  revalidatePath("/year-board");
  revalidatePath("/year-board/recap");
}

// Main goals show on the board, the Dashboard, Habits and Goals.
function revalidateGoals() {
  revalidatePath("/year-board");
  revalidatePath("/year-board/recap");
  revalidatePath("/");
  revalidatePath("/habits");
  revalidatePath("/roadmaps");
}

/** A quarter's main goal: a Goal (existing or new) kept alive by one habit, N days a week. */
export async function addMainGoal(quarter: string, formData: FormData): Promise<ActionResult> {
  const userId = await requireUserId();
  if (!isQuarterKey(quarter)) return { ok: false, error: "Unknown quarter." };
  const existing = await db
    .select({ roadmapId: quarterGoals.roadmapId })
    .from(quarterGoals)
    .where(and(eq(quarterGoals.userId, userId), eq(quarterGoals.quarter, quarter)));
  if (existing.length >= MAX_QUARTER_GOALS) {
    return { ok: false, error: `A quarter has at most ${MAX_QUARTER_GOALS} main goals. Remove one first.` };
  }
  const daysPerWeek = Number(formData.get("daysPerWeek") || 5);
  if (![5, 6, 7].includes(daysPerWeek)) return { ok: false, error: "Pick 5, 6 or 7 days a week." };

  // The goal: an existing one by id, or a new one by name.
  const goalRaw = String(formData.get("goalId") || "");
  const newGoal = String(formData.get("newGoal") || "").trim().slice(0, 200);
  let roadmapId: number;
  if (goalRaw && goalRaw !== "new") {
    roadmapId = Number(goalRaw);
    if (!(await ownsRow(roadmaps, roadmapId, userId))) return { ok: false, error: "Pick one of your goals." };
  } else {
    if (!newGoal) return { ok: false, error: "Name the goal." };
    const [row] = await db.insert(roadmaps).values({ userId, title: newGoal }).returning({ id: roadmaps.id });
    roadmapId = row.id;
  }
  if (existing.some((g) => g.roadmapId === roadmapId)) return { ok: false, error: "That goal is already on this quarter." };

  // The habit: an existing one (now linked to the goal), a new one, or none yet.
  const habitRaw = String(formData.get("habitId") || "");
  const newHabit = String(formData.get("newHabit") || "").trim().slice(0, 200);
  let habitId: number | null = null;
  if (habitRaw === "new") {
    if (!newHabit) return { ok: false, error: "Name the habit." };
    const [row] = await db.insert(habits).values({ userId, title: newHabit, roadmapId }).returning({ id: habits.id });
    habitId = row.id;
  } else if (habitRaw) {
    habitId = Number(habitRaw);
    if (!(await ownsRow(habits, habitId, userId))) return { ok: false, error: "Pick one of your habits." };
    await db.update(habits).set({ roadmapId }).where(and(eq(habits.id, habitId), eq(habits.userId, userId)));
  }

  await db.insert(quarterGoals).values({ userId, quarter, roadmapId, habitId, daysPerWeek, sortOrder: existing.length });
  revalidateGoals();
  return { ok: true };
}

export async function setMainGoalDays(id: number, daysPerWeek: number) {
  const userId = await requireUserId();
  if (![5, 6, 7].includes(daysPerWeek)) return;
  await db.update(quarterGoals).set({ daysPerWeek }).where(and(eq(quarterGoals.id, id), eq(quarterGoals.userId, userId)));
  revalidateGoals();
}

/** Takes a goal off the quarter; the Goal, its habit and its work stay. */
export async function removeMainGoal(id: number) {
  const userId = await requireUserId();
  await db.delete(quarterGoals).where(and(eq(quarterGoals.id, id), eq(quarterGoals.userId, userId)));
  revalidateGoals();
}

/** Saves the focus line of the week starting on `weekStart` (a Monday); blank removes it. */
export async function setWeekFocus(weekStart: string, focus: string): Promise<ActionResult> {
  const userId = await requireUserId();
  if (!isISODate(weekStart) || new Date(`${weekStart}T00:00:00`).getDay() !== 1) {
    return { ok: false, error: "Unknown week." };
  }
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

export async function createYearPlan(formData: FormData): Promise<ActionResult> {
  const userId = await requireUserId();
  const title = String(formData.get("title") || "").trim().slice(0, 200);
  if (!title) return { ok: false, error: "Give the plan a name." };
  const startDate = String(formData.get("startDate") || "");
  const endRaw = String(formData.get("endDate") || "") || startDate;
  if (!isISODate(startDate) || !isISODate(endRaw)) return { ok: false, error: "Pick a day." };
  const [from, to] = endRaw < startDate ? [endRaw, startDate] : [startDate, endRaw];
  const areaRaw = String(formData.get("area") || "personal");
  await db.insert(yearPlans).values({
    userId,
    title,
    startDate: from,
    endDate: to,
    area: isArea(areaRaw) ? areaRaw : "personal",
  });
  revalidateAll();
  return { ok: true };
}

export async function deleteYearPlan(id: number) {
  const userId = await requireUserId();
  await db.delete(yearPlans).where(and(eq(yearPlans.id, id), eq(yearPlans.userId, userId)));
  revalidateAll();
}
