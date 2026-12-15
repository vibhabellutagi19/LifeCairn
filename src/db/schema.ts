import {
  pgTable,
  serial,
  text,
  varchar,
  integer,
  boolean,
  date,
  numeric,
  timestamp,
  pgEnum,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const milestoneStatus = pgEnum("milestone_status", [
  "not_started",
  "in_progress",
  "done",
]);

export const financeEntryType = pgEnum("finance_entry_type", [
  "income",
  "expense",
]);

export const financeAccountType = pgEnum("finance_account_type", [
  "fd",
  "rd",
  "mutual_fund",
  "cash",
  "bank",
  "stocks",
  "other",
  "ppf",
]);

export const releaseStatus = pgEnum("release_status", [
  "planned",
  "in_progress",
  "released",
]);

export const projectTaskStatus = pgEnum("project_task_status", [
  "not_started",
  "in_progress",
  "blocked",
  "done",
  // Parked for later: hidden from every "what's next" view until brought back.
  "backlog",
]);

export const taskPriority = pgEnum("task_priority", ["low", "medium", "high"]);

// A roadmap is a generic goal track (Career, Money, Health, Relationship, or
// anything else the user adds). Each roadmap owns a list of milestones.
export const roadmaps = pgTable("roadmaps", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
  title: varchar("title", { length: 200 }).notNull(),
  category: varchar("category", { length: 100 }).notNull().default("General"),
  description: text("description"),
  color: varchar("color", { length: 20 }).notNull().default("orange"),
  startDate: date("start_date"),
  endDate: date("end_date"),
  // A main goal shows on the year board, the Dashboard and the nightly recap
  // between its start and end dates; at most 3 run at once (src/lib/goals.ts).
  main: boolean("main").notNull().default(false),
  area: varchar("area", { length: 20 }).notNull().default("other"), // see AREAS in src/lib/yearBoard.ts
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// A milestone is one checkpoint/phase within a roadmap (e.g. "Week 1 (Oct 1-15)").
export const milestones = pgTable("milestones", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
  roadmapId: integer("roadmap_id")
    .notNull()
    .references(() => roadmaps.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 300 }).notNull(),
  notes: text("notes"),
  targetDate: date("target_date"),
  status: milestoneStatus("status").notNull().default("not_started"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Day-wise tasks, optionally linked back to a roadmap for progress rollups.
export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
  title: varchar("title", { length: 300 }).notNull(),
  date: date("date"), // null: not planned yet (the week planner's Unplanned pile)
  completed: boolean("completed").notNull().default(false),
  roadmapId: integer("roadmap_id").references(() => roadmaps.id, {
    onDelete: "set null",
  }),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Point-in-time savings (FD, mutual fund, emergency fund, etc.) with running balance.
export const financeAccounts = pgTable("finance_accounts", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
  name: varchar("name", { length: 200 }).notNull(),
  type: financeAccountType("type").notNull().default("other"),
  balance: numeric("balance", { precision: 14, scale: 2 }).notNull().default("0"),
  currency: varchar("currency", { length: 3 }).notNull().default("INR"), // "INR" | "EUR"
  // Deposit terms (FD / RD only, all optional). Interest, maturity value and
  // payouts are computed from these in src/lib/deposits.ts, never stored.
  depositAmount: numeric("deposit_amount", { precision: 14, scale: 2 }), // FD principal, or RD monthly instalment
  interestRate: numeric("interest_rate", { precision: 5, scale: 2 }), // % per year
  depositStart: date("deposit_start"),
  depositMaturity: date("deposit_maturity"),
  interestPayout: varchar("interest_payout", { length: 10 }), // "maturity" | "monthly" | "quarterly"
  // Monthly investment (SIP, PPF, ...): amount and first date. Snapshot
  // figures are computed from these in src/lib/contributions.ts.
  contributionAmount: numeric("contribution_amount", { precision: 14, scale: 2 }),
  contributionStart: date("contribution_start"),
  notes: text("notes"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// A dated, month-level valuation. Snapshot items copy the account name/type so
// historical reports remain intact even if a live account is later renamed or
// removed.
export const financeSnapshots = pgTable(
  "finance_snapshots",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
    month: varchar("month", { length: 7 }).notNull(), // "2026-09"
    snapshotDate: date("snapshot_date").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [unique().on(table.userId, table.month)]
);

export const financeSnapshotItems = pgTable(
  "finance_snapshot_items",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
    snapshotId: integer("snapshot_id")
      .notNull()
      .references(() => financeSnapshots.id, { onDelete: "cascade" }),
    accountId: integer("account_id").notNull(),
    accountName: varchar("account_name", { length: 200 }).notNull(),
    accountType: financeAccountType("account_type").notNull(),
    investedAmount: numeric("invested_amount", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    currentValue: numeric("current_value", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    currency: varchar("currency", { length: 3 }).notNull().default("INR"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [unique().on(table.snapshotId, table.accountId)]
);

// Income / expense log entries for monthly cash-flow tracking.
export const financeEntries = pgTable("finance_entries", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
  date: date("date").notNull(),
  type: financeEntryType("type").notNull(),
  source: varchar("source", { length: 200 }).notNull(),
  category: varchar("category", { length: 100 }).notNull().default("Other"),
  // Always INR, so every total adds this column. A EUR entry is converted with
  // the user's EUR→INR rate when it is logged and keeps that value afterwards.
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull().default("INR"), // what was entered: "INR" | "EUR"
  originalAmount: numeric("original_amount", { precision: 14, scale: 2 }), // the EUR figure; null for INR entries
  notes: text("notes"),
  // Free-form labels (e.g. a trip name) to total spending across months/categories.
  tags: text("tags").array().notNull().default([]),
  // Set when the entry was added from a recurring item (finance_recurring), so
  // the same item isn't offered twice in one month.
  recurringId: integer("recurring_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Monthly spending limit per expense category; the same every month.
export const financeBudgets = pgTable(
  "finance_budgets",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
    category: varchar("category", { length: 100 }).notNull(),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [unique().on(table.userId, table.category)]
);

// Regular income/expenses (rent, salary, subscriptions) that can be added for
// the month in one tap. Each added entry points back here via recurring_id.
export const financeRecurring = pgTable("finance_recurring", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
  type: financeEntryType("type").notNull(),
  source: varchar("source", { length: 200 }).notNull(),
  category: varchar("category", { length: 100 }).notNull().default("Other"),
  // In the item's own currency (unlike finance_entries.amount, which is always
  // INR): a EUR regular is converted at the saved rate each month it is added.
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull().default("INR"), // "INR" | "EUR"
  tags: text("tags").array().notNull().default([]),
  dayOfMonth: integer("day_of_month").notNull().default(1), // 1–28
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Monthly passive/total income target vs what actually lands, per the money roadmap.
export const financeTargets = pgTable(
  "finance_targets",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
    month: varchar("month", { length: 7 }).notNull(), // "2026-10"
    targetAmount: numeric("target_amount", { precision: 14, scale: 2 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [unique().on(table.userId, table.month)]
);

// A client/freelance project. Optionally attached to a roadmap, which acts as
// its "Goal" (e.g. the Career roadmap owns both the gym app and homestay projects).
export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
  roadmapId: integer("roadmap_id").references(() => roadmaps.id, {
    onDelete: "set null",
  }),
  name: varchar("name", { length: 200 }).notNull(),
  client: varchar("client", { length: 200 }),
  status: varchar("status", { length: 50 }).notNull().default("Active"),
  startDate: date("start_date"),
  deadline: date("deadline"),
  rateValue: varchar("rate_value", { length: 100 }),
  paymentStatus: varchar("payment_status", { length: 100 }),
  notes: text("notes"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// A release/milestone within a project (e.g. v1.0, Beta, Launch). Tasks link to one.
export const releases = pgTable("releases", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 200 }).notNull(),
  startDate: date("start_date"),
  targetDate: date("target_date"),
  status: releaseStatus("status").notNull().default("planned"),
  notes: text("notes"),
  releaseNoteUrl: varchar("release_note_url", { length: 500 }),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// A work item within a project, optionally tied to a specific release.
export const projectTasks = pgTable("project_tasks", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  releaseId: integer("release_id").references(() => releases.id, {
    onDelete: "set null",
  }),
  title: varchar("title", { length: 300 }).notNull(),
  // Lets a task be addressed by its git feature-branch name in the URL
  // (/projects/:id/tasks/:branchName) instead of the raw numeric id.
  branchName: varchar("branch_name", { length: 200 }),
  priority: taskPriority("priority").notNull().default("medium"),
  status: projectTaskStatus("status").notNull().default("not_started"),
  startDate: date("start_date"),
  dueDate: date("due_date"),
  estHours: numeric("est_hours", { precision: 6, scale: 1 }),
  notes: text("notes"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// A habit to check off daily. Optionally tagged to a roadmap (e.g. "Walk 30
// min" -> Health), same pattern as day-wise tasks.
export const habits = pgTable("habits", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
  title: varchar("title", { length: 200 }).notNull(),
  roadmapId: integer("roadmap_id").references(() => roadmaps.id, {
    onDelete: "set null",
  }),
  // Genuinely finite habits (e.g. tied to a date range) can set an end date
  // so they drop off the active list on their own. Separate from `active`,
  // which is a manual pause/resume toggle for habits you might pick back up.
  endDate: date("end_date"),
  // Optional monthly goal: how many days a month this habit should be done
  // (e.g. walk on 20 days). Progress is derived from habit_logs each month.
  targetDays: integer("target_days"),
  // For a habit that drives a main goal: the weekly minimum (5–7 days), shown
  // as kept / on track / missed. Null for habits with no weekly minimum.
  daysPerWeek: integer("days_per_week"),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// One row per day a habit was completed. Streak and lifetime score are
// derived from these, never stored, so they're always consistent.
export const habitLogs = pgTable(
  "habit_logs",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
    habitId: integer("habit_id")
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [unique().on(table.habitId, table.date)]
);

// One finished focus session from the Pomodoro timer. The task title is
// copied so history still reads well after a task is renamed or deleted.
export const pomodoroSessions = pgTable("pomodoro_sessions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
  date: date("date").notNull(),
  minutes: integer("minutes").notNull(),
  taskId: integer("task_id").references(() => projectTasks.id, { onDelete: "set null" }),
  taskTitle: varchar("task_title", { length: 300 }),
  completedAt: timestamp("completed_at").notNull().defaultNow(),
});

// Timer durations, one row per user.
export const pomodoroSettings = pgTable("pomodoro_settings", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull().unique(), // Clerk user id
  focusMinutes: integer("focus_minutes").notNull().default(25),
  shortBreakMinutes: integer("short_break_minutes").notNull().default(5),
  longBreakMinutes: integer("long_break_minutes").notNull().default(15),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const habitRewardKind = pgEnum("habit_reward_kind", ["monthly_goal", "streak"]);

// Self-chosen rewards attached to a habit. A "monthly_goal" reward unlocks in
// any month the habit reaches its monthly goal (habits.target_days); a
// "streak" reward unlocks whenever a run of check-ins reaches streak_days.
export const habitRewards = pgTable("habit_rewards", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
  habitId: integer("habit_id")
    .notNull()
    .references(() => habits.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 200 }).notNull(),
  emoji: varchar("emoji", { length: 16 }),
  kind: habitRewardKind("kind").notNull().default("monthly_goal"),
  streakDays: integer("streak_days"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// A reward taken for one period, at most once per period: "yyyy-MM" for a
// monthly goal, "streak:yyyy-MM-dd" (the streak's first day) for a streak.
// The DB column is still called "month" from before streak rewards existed.
export const habitRewardClaims = pgTable(
  "habit_reward_claims",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
    rewardId: integer("reward_id")
      .notNull()
      .references(() => habitRewards.id, { onDelete: "cascade" }),
    period: varchar("month", { length: 24 }).notNull(),
    claimedAt: timestamp("claimed_at").notNull().defaultNow(),
  },
  (table) => [unique().on(table.rewardId, table.period)]
);

// One row per user: how the app (and the cat) should address them.
export const profiles = pgTable("profiles", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull().unique(), // Clerk user id
  nickname: varchar("nickname", { length: 30 }).notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// One row per user: app-wide preferences. Modules are stored as the ones
// switched OFF, so newly added modules default to on.
export const userSettings = pgTable("user_settings", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull().unique(), // Clerk user id
  disabledModules: text("disabled_modules").array().notNull().default([]),
  // Optional rate for showing INR + EUR savings as one total (₹ per €).
  eurToInr: numeric("eur_to_inr", { precision: 10, scale: 4 }),
  // Currency money is shown in and typed in by default: "INR" | "EUR" (EUR needs eur_to_inr).
  displayCurrency: varchar("display_currency", { length: 3 }).notNull().default("INR"),
  // Nightly Telegram recap: local "HH:mm" in time_zone, or null when off.
  nightlyTime: varchar("nightly_time", { length: 5 }),
  timeZone: varchar("time_zone", { length: 64 }).notNull().default("Europe/Berlin"),
  nightlySentOn: date("nightly_sent_on"), // local date of the last recap, so it goes once a night
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Circles: small groups that share chosen modules. Unlike every other table,
// access here goes through circle_members, not a user_id column on the row.
export const circles = pgTable("circles", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  createdBy: varchar("created_by", { length: 64 }).notNull(), // Clerk user id
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// role: "head" | "co_head" | "member". At most one head and one co-head per
// circle (partial unique indexes). Removing someone deletes the row only;
// their own data lives in their own tables and is untouched.
export const circleMembers = pgTable(
  "circle_members",
  {
    id: serial("id").primaryKey(),
    circleId: integer("circle_id")
      .notNull()
      .references(() => circles.id, { onDelete: "cascade" }),
    userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
    role: varchar("role", { length: 20 }).notNull().default("member"),
    joinedAt: timestamp("joined_at").notNull().defaultNow(),
  },
  (table) => [
    unique().on(table.circleId, table.userId),
    uniqueIndex("circle_one_head").on(table.circleId).where(sql`${table.role} = 'head'`),
    uniqueIndex("circle_one_co_head").on(table.circleId).where(sql`${table.role} = 'co_head'`),
  ]
);

// Which modules this circle shares with its members (module keys from src/lib/modules.ts).
export const circleModules = pgTable(
  "circle_modules",
  {
    id: serial("id").primaryKey(),
    circleId: integer("circle_id")
      .notNull()
      .references(() => circles.id, { onDelete: "cascade" }),
    module: varchar("module", { length: 30 }).notNull(),
  },
  (table) => [unique().on(table.circleId, table.module)]
);

// Pending invitations, matched to the invitee by email. Deleted once accepted,
// declined or revoked.
export const circleInvites = pgTable(
  "circle_invites",
  {
    id: serial("id").primaryKey(),
    circleId: integer("circle_id")
      .notNull()
      .references(() => circles.id, { onDelete: "cascade" }),
    email: varchar("email", { length: 320 }).notNull(), // lowercased
    role: varchar("role", { length: 20 }).notNull().default("member"),
    invitedBy: varchar("invited_by", { length: 64 }).notNull(), // Clerk user id
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [unique().on(table.circleId, table.email)]
);

// A habit shared into a circle by its owner. visibility: "progress" (title,
// done today, streak) or "full" (also the last 7 days and monthly goal). Rows
// are deleted when the owner leaves or is removed, so rejoining needs fresh consent.
export const habitShares = pgTable(
  "habit_shares",
  {
    id: serial("id").primaryKey(),
    habitId: integer("habit_id")
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    circleId: integer("circle_id")
      .notNull()
      .references(() => circles.id, { onDelete: "cascade" }),
    ownerId: varchar("owner_id", { length: 64 }).notNull(), // Clerk user id of the habit's owner
    visibility: varchar("visibility", { length: 20 }).notNull().default("progress"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [unique().on(table.habitId, table.circleId)]
);

// A cheer from a circle member on someone's shared habit, for one day.
export const habitReactions = pgTable(
  "habit_reactions",
  {
    id: serial("id").primaryKey(),
    habitId: integer("habit_id")
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    circleId: integer("circle_id")
      .notNull()
      .references(() => circles.id, { onDelete: "cascade" }),
    fromUserId: varchar("from_user_id", { length: 64 }).notNull(), // Clerk user id
    date: date("date").notNull(),
    emoji: varchar("emoji", { length: 8 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [unique().on(table.habitId, table.circleId, table.fromUserId, table.date, table.emoji)]
);

// How much of their own finance a person shows a circle. level: "summary"
// (total savings and this month's income / spending) or "accounts" (also the
// account names and balances). Individual entries and notes are never shared.
// Deleted when the owner leaves or is removed.
export const financeShares = pgTable(
  "finance_shares",
  {
    id: serial("id").primaryKey(),
    circleId: integer("circle_id")
      .notNull()
      .references(() => circles.id, { onDelete: "cascade" }),
    ownerId: varchar("owner_id", { length: 64 }).notNull(), // Clerk user id
    level: varchar("level", { length: 20 }).notNull().default("summary"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [unique().on(table.circleId, table.ownerId)]
);

// A Telegram chat linked to a user, so the bot can log entries for them.
// One chat per user and one user per chat.
export const telegramLinks = pgTable("telegram_links", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull().unique(), // Clerk user id
  chatId: varchar("chat_id", { length: 32 }).notNull().unique(),
  telegramUsername: varchar("telegram_username", { length: 64 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Short-lived one-time codes, created on Profile and sent to the bot as
// "/start <code>" to link a chat. Deleted once used.
export const telegramLinkCodes = pgTable("telegram_link_codes", {
  code: varchar("code", { length: 32 }).primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
  expiresAt: timestamp("expires_at").notNull(),
});

// The year board: a plan on one day or a run of days, coloured by area.
export const yearPlans = pgTable("year_plans", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
  title: varchar("title", { length: 200 }).notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(), // same as start for a one-day plan
  area: varchar("area", { length: 20 }).notNull().default("other"), // see AREAS in src/lib/yearBoard.ts
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// A week's one-line focus, shown on its card on the board.
export const weekFocus = pgTable(
  "week_focus",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id", { length: 64 }).notNull(), // Clerk user id
    weekStart: date("week_start").notNull(), // the Monday
    focus: varchar("focus", { length: 200 }).notNull(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [unique().on(table.userId, table.weekStart)]
);
