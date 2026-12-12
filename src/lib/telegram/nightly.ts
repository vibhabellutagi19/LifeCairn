import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { financeEntries, habitLogs, habits, projectTasks, projects, tasks, yearPlans } from "@/db/schema";
import { getDisabledModules } from "@/lib/moduleSettings";
import { shiftDateISO, weekRangeISO } from "@/lib/dates";
import { formatDateShort, formatMoney } from "@/lib/format";
import { entryShownSql, moneyView } from "@/lib/moneyView";
import { isActiveOnDate } from "@/lib/focusNext";
import { loadMainGoals } from "@/lib/mainGoals";
import { isOpenTask } from "@/lib/taskStatus";
import { esc } from "@/lib/telegram/api";

// Not a server action: callers pass a userId they already checked.

/** Starts every recap; a reply to a message starting with it adds tasks for tomorrow. */
export const NIGHTLY_MARK = "🌙";

const STATUS_NOTE: Record<string, string> = {
  kept: "kept ✓",
  "on track": "on track",
  "every day": "every day from here",
  missed: "missed this week",
};

/**
 * The bedtime recap for `today` (the person's local date): what got done,
 * how the main goals stand this week, and what's on tomorrow.
 */
export async function buildNightlyRecap(userId: string, today: string) {
  const tomorrow = shiftDateISO(today, 1);
  const disabled = await getDisabledModules(userId);
  const view = await moneyView(userId); // the ₹/€ switch
  const on = (key: string) => !disabled.includes(key as never);

  const [goals, doneTasks, tomorrowTasks, activeHabits, todayLogs, plans, openProjectTasks, spent] = await Promise.all([
    loadMainGoals(userId, today),
    db
      .select({ title: tasks.title })
      .from(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.date, today), eq(tasks.completed, true))),
    db
      .select({ title: tasks.title })
      .from(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.date, tomorrow), eq(tasks.completed, false)))
      .orderBy(asc(tasks.sortOrder), asc(tasks.id)),
    on("habits")
      ? db
          .select({ id: habits.id, title: habits.title, endDate: habits.endDate })
          .from(habits)
          .where(and(eq(habits.userId, userId), eq(habits.active, true)))
      : Promise.resolve([]),
    on("habits")
      ? db
          .select({ habitId: habitLogs.habitId })
          .from(habitLogs)
          .where(and(eq(habitLogs.userId, userId), eq(habitLogs.date, today)))
      : Promise.resolve([]),
    db
      .select({ title: yearPlans.title, startDate: yearPlans.startDate })
      .from(yearPlans)
      .where(and(eq(yearPlans.userId, userId), lte(yearPlans.startDate, tomorrow), gte(yearPlans.endDate, tomorrow))),
    on("projects")
      ? db
          .select({
            title: projectTasks.title,
            status: projectTasks.status,
            startDate: projectTasks.startDate,
            dueDate: projectTasks.dueDate,
            project: projects.name,
          })
          .from(projectTasks)
          .innerJoin(projects, and(eq(projects.id, projectTasks.projectId), eq(projects.userId, userId)))
          .where(and(eq(projectTasks.userId, userId), inArray(projectTasks.status, ["not_started", "in_progress", "blocked"])))
      : Promise.resolve([]),
    on("finance")
      ? db
          .select({ total: sql<string>`coalesce(sum(${entryShownSql(view)}), 0)` })
          .from(financeEntries)
          .where(and(eq(financeEntries.userId, userId), eq(financeEntries.type, "expense"), eq(financeEntries.date, today)))
      : Promise.resolve([]),
  ]);

  const doneHabitIds = new Set(todayLogs.map((l) => l.habitId));
  const goalHabitIds = new Set(goals.flatMap((g) => g.habits.map((h) => h.id)));
  const otherHabits = activeHabits.filter((h) => !goalHabitIds.has(h.id) && (!h.endDate || h.endDate >= today));
  const sameWeek = weekRangeISO(today).end >= tomorrow;

  const lines: string[] = [`${NIGHTLY_MARK} <b>Good night</b> · ${esc(formatDateShort(today))}`, ""];

  // Today
  lines.push("<b>Today</b>");
  for (const goal of goals) {
    for (const h of goal.habits) {
      const mark = h.doneToday ? "✅" : "▫️";
      const note = h.status ? ` · ${STATUS_NOTE[h.status]}` : "";
      lines.push(`${mark} ${esc(h.title)} <i>(${esc(goal.title)})</i> · ${h.weekDone}/${h.daysPerWeek ?? 7} this week${note}`);
    }
  }
  if (otherHabits.length > 0) {
    const done = otherHabits.filter((h) => doneHabitIds.has(h.id)).length;
    lines.push(`🔥 Other habits ${done}/${otherHabits.length}`);
  }
  for (const task of doneTasks.slice(0, 6)) lines.push(`✓ ${esc(task.title)}`);
  if (doneTasks.length > 6) lines.push(`✓ +${doneTasks.length - 6} more`);
  const spentToday = Number(spent[0]?.total ?? 0);
  if (on("finance") && spentToday > 0) lines.push(`💸 Spent ${formatMoney(spentToday, view.currency)}`);
  if (goals.length === 0 && otherHabits.length === 0 && doneTasks.length === 0) lines.push("<i>Nothing logged today.</i>");

  // Tomorrow
  lines.push("", `<b>Tomorrow</b> · ${esc(formatDateShort(tomorrow))}`);
  const tomorrowLines: string[] = [];
  for (const plan of plans) tomorrowLines.push(`📌 ${esc(plan.title)}${plan.startDate < tomorrow ? " (continues)" : ""}`);
  for (const goal of goals) {
    for (const h of goal.habits) {
      if (!h.daysPerWeek) continue;
      const need = h.daysPerWeek - h.weekDone;
      if (!sameWeek) tomorrowLines.push(`★ ${esc(h.title)} · new week, ${h.daysPerWeek} days to go`);
      else if (need > 0) tomorrowLines.push(`★ ${esc(h.title)} · ${need} more to keep the week`);
    }
  }
  for (const task of tomorrowTasks.slice(0, 8)) tomorrowLines.push(`☐ ${esc(task.title)}`);
  if (tomorrowTasks.length > 8) tomorrowLines.push(`☐ +${tomorrowTasks.length - 8} more`);
  const projectWork = openProjectTasks.filter((t) => isOpenTask(t.status) && isActiveOnDate(t, tomorrow));
  for (const task of projectWork.slice(0, 4)) tomorrowLines.push(`▶ ${esc(task.title)} <i>· ${esc(task.project)}</i>`);
  if (projectWork.length > 4) tomorrowLines.push(`▶ +${projectWork.length - 4} more project tasks`);
  lines.push(...(tomorrowLines.length > 0 ? tomorrowLines : ["<i>Nothing planned yet.</i>"]));

  lines.push("", "<i>Reply to this message to add tasks for tomorrow, one per line (#goal links one).</i>");
  return lines.join("\n");
}
