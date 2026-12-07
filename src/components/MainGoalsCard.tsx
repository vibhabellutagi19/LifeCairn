"use client";

import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { clsx } from "clsx";
import { toggleHabitLog } from "@/lib/actions/habits";
import { formatDateShort } from "@/lib/format";
import type { MainGoal } from "@/lib/mainGoals";
import type { WeekStatus } from "@/lib/weekStatus";
import { areaOf } from "@/lib/yearBoard";

const STATUS: Record<WeekStatus, { label: string; className: string }> = {
  kept: { label: "Kept", className: "bg-green text-white" },
  "on track": { label: "On track", className: "bg-surface text-ink" },
  "every day": { label: "Every day now", className: "bg-yellow text-ink" },
  missed: { label: "Missed", className: "bg-pink text-white" },
};

/**
 * The main goals running today, on the Dashboard: tick each goal's habits for
 * today, see the week against its minimum, and today's linked work.
 */
export function MainGoalsCard({ goals, today }: { goals: MainGoal[]; today: string }) {
  const [isPending, startTransition] = useTransition();
  const [shown, tick] = useOptimistic(goals, (all, habitId: number) =>
    all.map((g) => ({
      ...g,
      habits: g.habits.map((h) =>
        h.id === habitId ? { ...h, doneToday: !h.doneToday, weekDone: h.weekDone + (h.doneToday ? -1 : 1) } : h
      ),
    }))
  );

  if (goals.length === 0) {
    return (
      <Link
        href="/year-board"
        className="brut-border brut-shadow-sm brut-press flex flex-wrap items-center justify-between gap-3 rounded-lg bg-yellow/50 p-4"
      >
        <span>
          <span className="block font-display text-lg font-bold">Pick up to 3 main goals</span>
          <span className="text-sm font-medium">Each with an end date and a habit you do 5–7 days a week.</span>
        </span>
        <span className="text-sm font-bold uppercase tracking-wide">Set them →</span>
      </Link>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {shown.map((goal) => (
        <article
          key={goal.id}
          className="brut-border brut-shadow-sm flex flex-col gap-3 rounded-lg bg-surface p-4"
          style={{ borderTop: `8px solid ${areaOf(goal.area).color}` }}
        >
          <header className="flex items-baseline justify-between gap-2">
            <h3 className="min-w-0 font-display text-lg font-bold leading-tight">{goal.title}</h3>
            {goal.endDate ? <span className="shrink-0 text-[11px] font-bold uppercase text-muted">to {formatDateShort(goal.endDate)}</span> : null}
          </header>

          {goal.habits.length === 0 ? (
            <p className="text-sm font-semibold text-muted">No habit yet: add one on the Year board.</p>
          ) : (
            goal.habits.map((h) => {
              const status = h.status ? STATUS[h.status] : null;
              const min = h.daysPerWeek ?? 7;
              return (
                <div key={h.id} className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={isPending}
                    aria-pressed={h.doneToday}
                    aria-label={`${h.title} today`}
                    onClick={() =>
                      startTransition(async () => {
                        tick(h.id);
                        await toggleHabitLog(h.id, today, !h.doneToday);
                      })
                    }
                    className={clsx(
                      "brut-border brut-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-bold",
                      h.doneToday ? "bg-green text-white" : "bg-background text-muted"
                    )}
                  >
                    {h.doneToday ? "✓" : ""}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center justify-between gap-2 text-sm font-bold">
                      <span className="min-w-0 truncate">{h.title}</span>
                      <span className="flex shrink-0 items-center gap-1.5 text-[10px] uppercase">
                        <span className="text-muted">
                          {h.weekDone}/{min}
                        </span>
                        {status ? <span className={clsx("brut-border rounded-full px-1.5", status.className)}>{status.label}</span> : null}
                      </span>
                    </p>
                    <div className="mt-1 flex gap-1" aria-label={`${h.weekDone} of ${min} days this week`}>
                      {Array.from({ length: min }, (_, d) => (
                        <span key={d} className={clsx("h-2.5 flex-1 rounded-full border-2 border-ink", d < h.weekDone ? "bg-green" : "bg-background")} />
                      ))}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {goal.workToday.length > 0 ? (
            <ul className="space-y-1 border-t border-ink/10 pt-2 text-sm">
              {goal.workToday.slice(0, 3).map((title, j) => (
                <li key={j} className="flex gap-2">
                  <span aria-hidden className="text-muted">→</span>
                  <span className="min-w-0 truncate font-semibold">{title}</span>
                </li>
              ))}
              {goal.workToday.length > 3 ? <li className="text-xs font-semibold text-muted">+{goal.workToday.length - 3} more today</li> : null}
            </ul>
          ) : null}
        </article>
      ))}
    </div>
  );
}
