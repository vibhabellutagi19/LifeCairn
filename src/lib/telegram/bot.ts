import { revalidatePath } from "next/cache";
import { and, asc, eq, gt, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  financeEntries,
  habitLogs,
  habits,
  projectTasks,
  projects,
  tasks,
  telegramLinkCodes,
  telegramLinks,
  userSettings,
} from "@/db/schema";
import { currentMonthKey, monthRangeISO, shiftDateISO, todayISO } from "@/lib/dates";
import { EXPENSE_CATEGORIES } from "@/lib/financeCategories";
import { entryShown, formatDateShort, formatMoney, type MoneyView } from "@/lib/format";
import { entryShownSql, moneyView } from "@/lib/moneyView";
import { entryMoney } from "@/lib/entryMoney";
import { matchRegulars } from "@/lib/regularMatch";
import { getDisabledModules } from "@/lib/moduleSettings";
import type { ModuleKey } from "@/lib/modules";
import { answerCallback, editMessage, esc, sendMessage, type InlineKeyboard } from "@/lib/telegram/api";
import { parseEntry, parseTask } from "@/lib/telegram/parse";
import { NIGHTLY_MARK } from "@/lib/telegram/nightly";
import { DEFAULT_TIME_ZONE, localNow } from "@/lib/localTime";
import { resolveTag } from "@/lib/mainGoals";

// The subset of a Telegram Update this bot reads.
export type TelegramUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type: string };
    from?: { username?: string };
    text?: string;
    /** The message this one replies to (replies to the nightly recap add tasks). */
    reply_to_message?: { text?: string };
  };
  callback_query?: {
    id: string;
    data?: string;
    message?: { message_id: number; chat: { id: number } };
  };
};

const TASK_STATUSES = [
  { key: "in_progress", label: "▶ In progress" },
  { key: "blocked", label: "■ Blocked" },
  { key: "done", label: "✓ Done" },
  { key: "not_started", label: "↺ Not started" },
] as const;
const OPEN_TASK_STATUSES = ["in_progress", "not_started", "blocked"] as const;
const STATUS_LABEL: Record<string, string> = {
  in_progress: "in progress",
  not_started: "not started",
  blocked: "blocked",
  done: "done",
  backlog: "backlog",
};

const HELP = [
  "<b>LifeCairn bot</b>",
  "",
  "<b>/e</b> 250 Swiggy food #trip — log an expense (in your ₹/€ choice; write €12 or ₹250 to say which)",
  "   category, #tags and a date are optional",
  "   dates: <i>yesterday</i>, <i>3d</i> (3 days ago), <i>mon</i>, <i>3/11</i>, <i>2026-11-03</i>",
  "<b>/i</b> 50000 salary — log income",
  "<b>/h</b> — tick today's habits",
  "<b>/t</b> — update a project task's status",
  "<b>/add</b> call bank fri #german — add a task",
  "   today until 6 pm, tomorrow after; <i>today</i>, <i>tmr</i>, <i>fri</i>, <i>dec 12</i> pick the day; #word links a goal",
  "<b>/today</b> — today at a glance",
  "<b>/unlink</b> — disconnect this chat",
].join("\n");

function revalidateFinance() {
  revalidatePath("/finance");
  revalidatePath("/");
  revalidatePath("/year-board", "layout");
}

function revalidateHabits() {
  revalidatePath("/habits");
  revalidatePath("/habits/rewards");
  revalidatePath("/");
}

function revalidateProject(projectId: number) {
  revalidatePath("/projects");
  revalidatePath("/");
  revalidatePath(`/projects/${projectId}`);
  revalidatePath(`/projects/${projectId}/tasks`, "layout");
  revalidatePath(`/projects/${projectId}/releases`, "layout");
}

async function linkedUser(chatId: string) {
  const row = await db.query.telegramLinks.findFirst({ where: eq(telegramLinks.chatId, chatId) });
  return row?.userId ?? null;
}

async function moduleOff(userId: string, key: ModuleKey) {
  return (await getDisabledModules(userId)).includes(key);
}

/* ------------------------------------------------------------------ */
/* Linking                                                             */
/* ------------------------------------------------------------------ */

async function linkChat(chatId: string, code: string, username: string | undefined) {
  const row = await db.query.telegramLinkCodes.findFirst({
    where: and(eq(telegramLinkCodes.code, code), gt(telegramLinkCodes.expiresAt, new Date())),
  });
  if (!row) {
    await sendMessage(chatId, "That link code is invalid or expired. Make a new one on your LifeCairn Profile page.");
    return;
  }
  await db.transaction(async (tx) => {
    await tx.delete(telegramLinkCodes).where(eq(telegramLinkCodes.userId, row.userId));
    // A chat belongs to one user and a user to one chat: drop either old link.
    await tx
      .delete(telegramLinks)
      .where(or(eq(telegramLinks.chatId, chatId), eq(telegramLinks.userId, row.userId)));
    await tx.insert(telegramLinks).values({ userId: row.userId, chatId, telegramUsername: username ?? null });
  });
  revalidatePath("/profile");
  await sendMessage(chatId, `✓ Linked to your LifeCairn account.\n\n${HELP}`);
}

/* ------------------------------------------------------------------ */
/* Finance                                                             */
/* ------------------------------------------------------------------ */

function categoryKeyboard(entryId: number): InlineKeyboard {
  const rows: InlineKeyboard = [];
  EXPENSE_CATEGORIES.forEach((c, i) => {
    if (i % 3 === 0) rows.push([]);
    rows[rows.length - 1].push({ text: c, callback_data: `ec:${entryId}:${i}` });
  });
  rows.push([{ text: "↩ Undo", callback_data: `eu:${entryId}` }]);
  return rows;
}

/** "✓ Expense €12 (₹1,080) · Lidl · Food": the shown currency first, then the other one. */
function entryLine(
  view: MoneyView,
  entry: {
  type: string;
  amount: string | number;
  currency?: string;
  originalAmount?: string | null;
  source: string;
  category: string;
  date: string;
  tags: string[];
  }
) {
  const isEuro = entry.currency === "EUR" && entry.originalAmount;
  const other =
    view.currency === "INR"
      ? isEuro
        ? formatMoney(entry.originalAmount!, "EUR", true)
        : null
      : formatMoney(entry.amount, "INR");
  const parts = [
    `${entry.type === "income" ? "Income" : "Expense"} <b>${formatMoney(entryShown(entry, view), view.currency, true)}</b>${other ? ` (${other})` : ""}`,
    esc(entry.source),
    ...(entry.type === "expense" ? [esc(entry.category)] : []),
    ...entry.tags.map((t) => `#${esc(t)}`),
  ];
  const day = entry.date === todayISO() ? "" : ` · ${formatDateShort(entry.date)}`;
  return `✓ ${parts.join(" · ")}${day}`;
}

async function logEntry(chatId: string, userId: string, kind: "expense" | "income", args: string) {
  if (await moduleOff(userId, "finance")) {
    await sendMessage(chatId, "Finance is switched off in your LifeCairn Profile.");
    return;
  }
  if (!args.trim()) {
    await sendMessage(
      chatId,
      kind === "expense" ? "Send it like: <b>/e 250 Swiggy food #trip</b>" : "Send it like: <b>/i 50000 salary</b>"
    );
    return;
  }
  const view = await moneyView(userId);
  const parsed = parseEntry(args, kind, undefined, view.currency);
  if (!parsed.ok) {
    await sendMessage(chatId, `${parsed.error} Try: <b>${kind === "expense" ? "/e 250 Swiggy" : "/i 50000 salary"}</b>`);
    return;
  }
  const { amount, currency, source, category, guessed, tags, date } = parsed.entry;
  const converted = await entryMoney(userId, amount, currency);
  if (!converted.ok) {
    await sendMessage(chatId, converted.error);
    return;
  }
  const [recurringId] = await matchRegulars(userId, [{ type: kind, source, date }]);
  const [entry] = await db
    .insert(financeEntries)
    .values({
      userId,
      type: kind,
      ...converted.money,
      source,
      category: kind === "expense" ? (category ?? "Other") : "Other",
      tags,
      date,
      recurringId,
    })
    .returning();
  revalidateFinance();

  if (kind === "income") {
    await sendMessage(chatId, entryLine(view, entry), [[{ text: "↩ Undo", callback_data: `eu:${entry.id}` }]]);
    return;
  }
  // No category, or only a guess: offer the picker so it can be fixed with one tap.
  const note = !category ? "\nPick a category:" : guessed ? "\nWrong category? Tap another:" : "";
  await sendMessage(
    chatId,
    `${entryLine(view, entry)}${note}`,
    !category || guessed ? categoryKeyboard(entry.id) : [[{ text: "↩ Undo", callback_data: `eu:${entry.id}` }]]
  );
}

async function setEntryCategory(chatId: string, messageId: number, userId: string, entryId: number, index: number) {
  const category = EXPENSE_CATEGORIES[index];
  if (!category) return;
  const [entry] = await db
    .update(financeEntries)
    .set({ category })
    .where(and(eq(financeEntries.id, entryId), eq(financeEntries.userId, userId), eq(financeEntries.type, "expense")))
    .returning();
  if (!entry) {
    await editMessage(chatId, messageId, "That expense no longer exists.");
    return;
  }
  revalidateFinance();
  await editMessage(chatId, messageId, entryLine(await moneyView(userId), entry), [[{ text: "↩ Undo", callback_data: `eu:${entry.id}` }]]);
}

async function undoEntry(chatId: string, messageId: number, userId: string, entryId: number) {
  const [entry] = await db
    .delete(financeEntries)
    .where(and(eq(financeEntries.id, entryId), eq(financeEntries.userId, userId)))
    .returning();
  if (entry) revalidateFinance();
  const view = await moneyView(userId);
  await editMessage(
    chatId,
    messageId,
    entry
      ? `<s>${esc(entry.source)} ${formatMoney(entryShown(entry, view), view.currency, true)}</s> — removed.`
      : "Already removed."
  );
}

/* ------------------------------------------------------------------ */
/* Habits                                                              */
/* ------------------------------------------------------------------ */

async function habitView(userId: string) {
  const today = todayISO();
  const active = await db
    .select({ id: habits.id, title: habits.title })
    .from(habits)
    .where(
      and(
        eq(habits.userId, userId),
        eq(habits.active, true),
        or(isNull(habits.endDate), gte(habits.endDate, today))
      )
    )
    .orderBy(asc(habits.sortOrder), asc(habits.id));
  const done = new Set(
    active.length
      ? (
          await db
            .select({ habitId: habitLogs.habitId })
            .from(habitLogs)
            .where(
              and(
                eq(habitLogs.userId, userId),
                eq(habitLogs.date, today),
                inArray(
                  habitLogs.habitId,
                  active.map((h) => h.id)
                )
              )
            )
        ).map((r) => r.habitId)
      : []
  );
  if (active.length === 0) {
    return { text: "You have no active habits.", keyboard: [] as InlineKeyboard, done: 0, total: 0 };
  }
  const keyboard: InlineKeyboard = active.map((h) => [
    { text: `${done.has(h.id) ? "✅" : "⬜"} ${h.title}`.slice(0, 64), callback_data: `h:${h.id}` },
  ]);
  return {
    text: `<b>Habits today</b> · ${done.size}/${active.length} done\nTap to tick or untick.`,
    keyboard,
    done: done.size,
    total: active.length,
  };
}

async function showHabits(chatId: string, userId: string) {
  if (await moduleOff(userId, "habits")) {
    await sendMessage(chatId, "Habits are switched off in your LifeCairn Profile.");
    return;
  }
  const view = await habitView(userId);
  await sendMessage(chatId, view.text, view.keyboard);
}

async function toggleHabit(chatId: string, messageId: number, userId: string, habitId: number) {
  const today = todayISO();
  const habit = await db.query.habits.findFirst({ where: and(eq(habits.id, habitId), eq(habits.userId, userId)) });
  if (!habit) return;
  const removed = await db
    .delete(habitLogs)
    .where(and(eq(habitLogs.userId, userId), eq(habitLogs.habitId, habitId), eq(habitLogs.date, today)))
    .returning({ id: habitLogs.id });
  if (removed.length === 0) {
    await db
      .insert(habitLogs)
      .values({ userId, habitId, date: today })
      .onConflictDoNothing({ target: [habitLogs.habitId, habitLogs.date] });
  }
  revalidateHabits();
  const view = await habitView(userId);
  await editMessage(chatId, messageId, view.text, view.keyboard);
}

/* ------------------------------------------------------------------ */
/* Project tasks                                                       */
/* ------------------------------------------------------------------ */

async function taskListView(userId: string) {
  const rows = await db
    .select({
      id: projectTasks.id,
      title: projectTasks.title,
      status: projectTasks.status,
      project: projects.name,
    })
    .from(projectTasks)
    .innerJoin(projects, and(eq(projects.id, projectTasks.projectId), eq(projects.userId, userId)))
    .where(and(eq(projectTasks.userId, userId), inArray(projectTasks.status, [...OPEN_TASK_STATUSES])))
    .orderBy(
      sql`case ${projectTasks.status} when 'in_progress' then 0 when 'blocked' then 1 else 2 end`,
      sql`case ${projectTasks.priority} when 'high' then 0 when 'medium' then 1 else 2 end`,
      asc(projectTasks.dueDate),
      asc(projectTasks.id)
    )
    .limit(20);
  if (rows.length === 0) return { text: "No open project tasks. 🎉", keyboard: [] as InlineKeyboard };
  const icon: Record<string, string> = { in_progress: "▶", blocked: "■", not_started: "○" };
  const keyboard: InlineKeyboard = rows.map((t) => [
    { text: `${icon[t.status] ?? "○"} ${t.title} · ${t.project}`.slice(0, 64), callback_data: `tk:${t.id}` },
  ]);
  return { text: "<b>Open tasks</b> — tap one to change its status.", keyboard };
}

async function showTasks(chatId: string, userId: string) {
  if (await moduleOff(userId, "projects")) {
    await sendMessage(chatId, "Projects are switched off in your LifeCairn Profile.");
    return;
  }
  const view = await taskListView(userId);
  await sendMessage(chatId, view.text, view.keyboard);
}

async function pickTaskStatus(chatId: string, messageId: number, userId: string, taskId: number) {
  const [task] = await db
    .select({ title: projectTasks.title, status: projectTasks.status, project: projects.name })
    .from(projectTasks)
    .innerJoin(projects, eq(projects.id, projectTasks.projectId))
    .where(and(eq(projectTasks.id, taskId), eq(projectTasks.userId, userId)))
    .limit(1);
  if (!task) {
    await editMessage(chatId, messageId, "That task no longer exists.");
    return;
  }
  const options = TASK_STATUSES.filter((s) => s.key !== task.status).map((s) => ({
    text: s.label,
    callback_data: `ts:${taskId}:${TASK_STATUSES.findIndex((x) => x.key === s.key)}`,
  }));
  await editMessage(
    chatId,
    messageId,
    `<b>${esc(task.title)}</b>\n${esc(task.project)} · now ${STATUS_LABEL[task.status] ?? task.status}`,
    [options.slice(0, 2), options.slice(2), [{ text: "‹ Back to tasks", callback_data: "tl" }]]
  );
}

async function setTaskStatus(chatId: string, messageId: number, userId: string, taskId: number, index: number) {
  const status = TASK_STATUSES[index]?.key;
  if (!status) return;
  const [task] = await db
    .update(projectTasks)
    .set({ status })
    .where(and(eq(projectTasks.id, taskId), eq(projectTasks.userId, userId)))
    .returning({ title: projectTasks.title, projectId: projectTasks.projectId });
  if (!task) {
    await editMessage(chatId, messageId, "That task no longer exists.");
    return;
  }
  revalidateProject(task.projectId);
  await editMessage(chatId, messageId, `✓ <b>${esc(task.title)}</b> is now ${STATUS_LABEL[status]}.`, [
    [{ text: "‹ Back to tasks", callback_data: "tl" }],
  ]);
}

/* ------------------------------------------------------------------ */
/* Today                                                               */
/* ------------------------------------------------------------------ */

async function showToday(chatId: string, userId: string) {
  const disabled = await getDisabledModules(userId);
  const today = todayISO();
  const lines = [`<b>Today</b> · ${formatDateShort(today)}`];

  if (!disabled.includes("finance")) {
    const { start, end } = monthRangeISO(currentMonthKey());
    const view = await moneyView(userId);
    const shown = entryShownSql(view);
    const [row] = await db
      .select({
        today: sql<string>`coalesce(sum(${shown}) filter (where ${financeEntries.date} = ${today}), 0)`,
        month: sql<string>`coalesce(sum(${shown}), 0)`,
      })
      .from(financeEntries)
      .where(
        and(
          eq(financeEntries.userId, userId),
          eq(financeEntries.type, "expense"),
          gte(financeEntries.date, start),
          lte(financeEntries.date, end)
        )
      );
    lines.push(
      `💸 Spent today ${formatMoney(row?.today ?? 0, view.currency)} · this month ${formatMoney(row?.month ?? 0, view.currency)}`
    );
  }
  if (!disabled.includes("habits")) {
    const { done, total } = await habitView(userId);
    lines.push(total > 0 ? `🔥 Habits ${done}/${total} done` : "🔥 No active habits");
  }
  if (!disabled.includes("projects")) {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(projectTasks)
      .where(and(eq(projectTasks.userId, userId), eq(projectTasks.status, "in_progress")));
    lines.push(`▶ ${row?.count ?? 0} tasks in progress`);
  }
  await sendMessage(chatId, lines.join("\n"));
}

/* ------------------------------------------------------------------ */
/* Tasks from Telegram                                                 */
/* ------------------------------------------------------------------ */

function revalidateTasks() {
  revalidatePath("/");
  revalidatePath("/year-board", "layout");
}

/** The person's local date and hour (the server runs in UTC). */
async function localDay(userId: string) {
  const settings = await db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) });
  return localNow(settings?.timeZone ?? DEFAULT_TIME_ZONE);
}

/**
 * Adds tasks. Each line is one task. `forceTomorrow` is for replies to the
 * nightly recap; otherwise today until 6 pm and tomorrow after, unless a date word says otherwise.
 */
async function addTasks(chatId: string, userId: string, text: string, forceTomorrow: boolean) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 20);
  if (lines.length === 0) {
    await sendMessage(chatId, "Send it like: <b>/add call bank fri</b>");
    return;
  }
  const now = await localDay(userId);
  const tomorrow = shiftDateISO(now.date, 1);
  const fallback = forceTomorrow || now.hour >= 18 ? tomorrow : now.date;
  const added: string[] = [];
  for (const line of lines) {
    const task = parseTask(line, now.date, fallback);
    if (!task) continue;
    const date = forceTomorrow && !task.dateGiven ? tomorrow : task.date;
    const tagged = task.goalTag ? await resolveTag(userId, task.goalTag, date) : null;
    if (tagged?.project) {
      await db.insert(projectTasks).values({ userId, projectId: tagged.project.id, title: task.title, dueDate: date });
      revalidatePath(`/projects/${tagged.project.id}`);
      revalidatePath(`/projects/${tagged.project.id}/tasks`, "layout");
    } else {
      await db.insert(tasks).values({ userId, title: task.title, date, roadmapId: tagged?.goal?.id ?? null });
    }
    const day = date === now.date ? "today" : date === tomorrow ? "tomorrow" : formatDateShort(date);
    const unknownTag = task.goalTag && !tagged ? ` <i>(nothing matches #${esc(task.goalTag)})</i>` : "";
    const where = tagged?.project ? ` · ▤ ${esc(tagged.project.name)}` : tagged?.goal ? ` · ★ ${esc(tagged.goal.title)}` : "";
    added.push(`☐ ${esc(task.title)} → ${day}${where}${unknownTag}`);
  }
  if (added.length === 0) {
    await sendMessage(chatId, "I couldn't find a task in that. Try: <b>/add call bank fri</b>");
    return;
  }
  revalidateTasks();
  await sendMessage(chatId, `Added ${added.length === 1 ? "a task" : `${added.length} tasks`}:\n${added.join("\n")}`);
}

/* ------------------------------------------------------------------ */
/* Dispatch                                                            */
/* ------------------------------------------------------------------ */

async function handleMessage(message: NonNullable<TelegramUpdate["message"]>) {
  const chatId = String(message.chat.id);
  const text = (message.text ?? "").trim();
  if (message.chat.type !== "private") {
    await sendMessage(chatId, "Please message me in a private chat.");
    return;
  }
  // "/e@MyBot 12 lidl" → command "e", args "12 lidl".
  const match = text.match(/^\/([a-z]+)(?:@\w+)?\s*([\s\S]*)$/i);
  const command = match?.[1].toLowerCase() ?? "";
  const args = match?.[2] ?? text;

  if (command === "start" && args) {
    await linkChat(chatId, args.trim(), message.from?.username);
    return;
  }

  const userId = await linkedUser(chatId);
  if (!userId) {
    await sendMessage(
      chatId,
      "This chat isn't linked yet. In LifeCairn, open <b>Profile → Telegram</b> and tap <b>Link Telegram</b>."
    );
    return;
  }

  // A plain reply to the nightly recap: each line is a task for tomorrow.
  if (!match && message.reply_to_message?.text?.startsWith(NIGHTLY_MARK)) {
    return addTasks(chatId, userId, text, true);
  }

  switch (command) {
    case "add":
    case "a":
      return addTasks(chatId, userId, args, false);
    case "e":
    case "expense":
      return logEntry(chatId, userId, "expense", args);
    case "i":
    case "income":
      return logEntry(chatId, userId, "income", args);
    case "h":
    case "habits":
      return showHabits(chatId, userId);
    case "t":
    case "tasks":
      return showTasks(chatId, userId);
    case "today":
      return showToday(chatId, userId);
    case "unlink":
      await db.delete(telegramLinks).where(eq(telegramLinks.chatId, chatId));
      revalidatePath("/profile");
      return void (await sendMessage(chatId, "Unlinked. Link again any time from your Profile page."));
    case "":
      // Plain text with an amount is treated as an expense, e.g. "250 swiggy".
      if (parseEntry(text, "expense").ok) return logEntry(chatId, userId, "expense", text);
      return void (await sendMessage(chatId, HELP));
    default:
      return void (await sendMessage(chatId, HELP));
  }
}

async function handleCallback(query: NonNullable<TelegramUpdate["callback_query"]>) {
  const message = query.message;
  if (!message) return void (await answerCallback(query.id));
  const chatId = String(message.chat.id);
  const userId = await linkedUser(chatId);
  if (!userId) return void (await answerCallback(query.id, "This chat isn't linked."));

  const [kind, a, b] = (query.data ?? "").split(":");
  const id = Number(a);
  const index = Number(b);
  await answerCallback(query.id);
  const mid = message.message_id;

  if (kind === "ec" && Number.isInteger(id)) return setEntryCategory(chatId, mid, userId, id, index);
  if (kind === "eu" && Number.isInteger(id)) return undoEntry(chatId, mid, userId, id);
  if (kind === "h" && Number.isInteger(id)) return toggleHabit(chatId, mid, userId, id);
  if (kind === "tk" && Number.isInteger(id)) return pickTaskStatus(chatId, mid, userId, id);
  if (kind === "ts" && Number.isInteger(id)) return setTaskStatus(chatId, mid, userId, id, index);
  if (kind === "tl") {
    const view = await taskListView(userId);
    return void (await editMessage(chatId, mid, view.text, view.keyboard));
  }
}

export async function handleUpdate(update: TelegramUpdate) {
  if (update.message) return handleMessage(update.message);
  if (update.callback_query) return handleCallback(update.callback_query);
}
