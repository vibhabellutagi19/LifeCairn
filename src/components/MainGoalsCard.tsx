"use client";

import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { clsx } from "clsx";
import { toggleHabitLog } from "@/lib/actions/habits";
import type { MainGoal } from "@/lib/mainGoals";
import type { WeekStatus } from "@/lib/weekStatus";

const STATUS: Record<WeekStatus, { label: string; className: string }> = {
  kept: { label: "Kept this week", className: "bg-green text-white" },
  "on track": { label: "On track", className: "bg-surface text-ink" },
  "every day": { label: "Every day now", className: "bg-yellow text-ink" },
  missed: { label: "Missed this week", className: "bg-pink text-white" },
};

/**
 * The quarter's main goals on the Dashboard: each goal's non-negotiable habit
 * (tick it for today), this week against its minimum, and today's linked work.
 */
export function MainGoalsCard({ goals, today, quarterLabel }: { goals: MainGoal[]; today: string; quarterLabel: string }) {
  const [isPending, startTransition] = useTransition();
  const [shown, tick] = useOptimistic(goals, (all, habitId: number) =>
    all.map((g) =>
      g.habitId === habitId
        ? { ...g, doneToday: !g.doneToday, weekDone: g.weekDone + (g.doneToday ? -1 : 1) }
        : g
    )
  );

  if (goals.length === 0) {
    return (
      <Link
        href="/year-board"
        className="brut-border brut-shadow-sm brut-press flex flex-wrap items-center justify-between gap-3 rounded-lg bg-yellow/50 p-4"
      >
        <span>
          <span className="block font-display text-lg font-bold">Pick up to 3 main goals for {quarterLabel}</span>
          <span className="text-sm font-medium">Each one kept alive by a habit you do 5–7 days a week.</span>
        </span>
        <span className="text-sm font-bold uppercase tracking-wide">Set them →</span>
      </Link>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {shown.map((goal, i) => {
        const status = goal.status === null ? null : STATUS[goal.status];
        return (
          <article key={goal.id} className="brut-border brut-shadow-sm flex flex-col gap-3 rounded-lg bg-surface p-4">
            <header className="flex items-start gap-2">
              <span className="font-display text-2xl font-bold leading-none text-orange">{i + 1}</span>
              <h3 className="min-w-0 flex-1 font-display text-lg font-bold leading-tight">{goal.title}</h3>
            </header>

            {goal.habitId !== null ? (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={isPending}
                  aria-pressed={goal.doneToday}
                  aria-label={`${goal.habitTitle} today`}
                  onClick={() =>
                    startTransition(async () => {
                      tick(goal.habitId!);
                      await toggleHabitLog(goal.habitId!, today, !goal.doneToday);
                    })
                  }
                  className={clsx(
                    "brut-border brut-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-bold",
                    goal.doneToday ? "bg-green text-white" : "bg-background text-muted"
                  )}
                >
                  {goal.doneToday ? "✓" : ""}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{goal.habitTitle}</p>
                  <div className="mt-1 flex gap-1" aria-label={`${goal.weekDone} of ${goal.daysPerWeek} days this week`}>
                    {Array.from({ length: goal.daysPerWeek }, (_, d) => (
                      <span
                        key={d}
                        className={clsx("h-2.5 flex-1 rounded-full border-2 border-ink", d < goal.weekDone ? "bg-green" : "bg-background")}
                      />
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm font-semibold text-muted">No habit yet: add one on the Year board.</p>
            )}

            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase">
              <span className="text-muted">
                {goal.weekDone}/{goal.daysPerWeek} this week
              </span>
              {status ? <span className={clsx("brut-border rounded-full px-2 py-0.5", status.className)}>{status.label}</span> : null}
            </div>

            {goal.workToday.length > 0 ? (
              <ul className="space-y-1 border-t border-ink/10 pt-2 text-sm">
                {goal.workToday.slice(0, 3).map((title, j) => (
                  <li key={j} className="flex gap-2">
                    <span aria-hidden className="text-muted">→</span>
                    <span className="min-w-0 truncate font-semibold">{title}</span>
                  </li>
                ))}
                {goal.workToday.length > 3 ? (
                  <li className="text-xs font-semibold text-muted">+{goal.workToday.length - 3} more today</li>
                ) : null}
              </ul>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
