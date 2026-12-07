"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import { Button, Input } from "@/components/ui";
import { addGoalHabit, removeMainGoal, saveMainGoal, setHabitWeeklyMin, unlinkGoalHabit } from "@/lib/actions/year";
import { formatDateShort } from "@/lib/format";
import type { GoalRow } from "@/lib/mainGoals";
import { AREAS, MAX_ACTIVE_GOALS, areaOf, type AreaKey, type BoardWeek } from "@/lib/yearBoard";
import { weekStatus, type WeekStatus } from "@/lib/weekStatus";

type Plan = { id: number; title: string; startDate: string; endDate: string; area: string };
type Habit = { id: number; title: string; endDate: string | null };

const STATUS_STYLE: Record<WeekStatus, { label: string; className: string }> = {
  kept: { label: "Kept", className: "bg-green text-white" },
  "on track": { label: "On track", className: "bg-surface text-ink" },
  "every day": { label: "Every day now", className: "bg-yellow text-ink" },
  missed: { label: "Missed", className: "bg-pink text-white" },
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const day = (iso: string) => new Date(`${iso}T00:00:00`);
const short = (iso: string) => `${MONTHS[day(iso).getMonth()]} ${day(iso).getDate()}`;
function range(week: BoardWeek) {
  const [a, b] = [week.days[0], week.days[6]];
  return day(a).getMonth() === day(b).getMonth() ? `${short(a)}–${day(b).getDate()}` : `${short(a)} – ${short(b)}`;
}
const runs = (goal: GoalRow, from: string, to: string) => (!goal.startDate || goal.startDate <= to) && (!goal.endDate || goal.endDate >= from);

export function YearBoard({
  year,
  today,
  weeks,
  plans,
  goals,
  goalOptions,
  habitsOn: habitsModuleOn,
  weekFocus,
  habits,
  habitLogs,
}: {
  year: number;
  today: string;
  weeks: BoardWeek[];
  plans: Plan[];
  /** Main goals running at some point this year, with the habits that drive them. */
  goals: GoalRow[];
  /** Goals not on the board yet, to put one on it. */
  goalOptions: { id: number; title: string }[];
  habitsOn: boolean;
  weekFocus: Record<string, string>;
  habits: Habit[];
  /** "habitId:yyyy-MM-dd" for every check-in in the year. */
  habitLogs: string[];
}) {
  const [hidden, setHidden] = useState<AreaKey[]>([]);
  // Phones: earlier quarters fold away so the wall opens near this week.
  const [showPast, setShowPast] = useState(false);
  // On wide screens the wall scrolls inside its own panel; start it at this week.
  const wallRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const wall = wallRef.current;
    const now = wall?.querySelector<HTMLElement>("[data-now]");
    if (!wall || !now || wall.scrollHeight <= wall.clientHeight) return;
    wall.scrollTop = now.getBoundingClientRect().top - wall.getBoundingClientRect().top - wall.clientHeight / 3;
  }, [year]);
  const logs = new Set(habitLogs);

  const shownPlans = plans.filter((plan) => !hidden.includes(areaOf(plan.area).key));
  const plansOn = (date: string) => shownPlans.filter((plan) => plan.startDate <= date && plan.endDate >= date);
  const habitsOn = (date: string) => habits.filter((h) => !h.endDate || h.endDate >= date);
  const doneOn = (date: string) => habitsOn(date).filter((h) => logs.has(`${h.id}:${date}`)).length;

  const isThisYear = Number(today.slice(0, 4)) === year;
  const nowWeek = weeks.find((w) => w.days[0] <= today && w.days[6] >= today) ?? null;
  const yearEnd = `${year}-12-31`;
  const daysLeft = isThisYear ? Math.round((day(yearEnd).getTime() - day(today).getTime()) / 86_400_000) : 0;
  const daysInYear = Math.round((day(yearEnd).getTime() - day(`${year}-01-01`).getTime()) / 86_400_000) + 1;
  const gone = isThisYear ? Math.round(((daysInYear - daysLeft) / daysInYear) * 100) : year < Number(today.slice(0, 4)) ? 100 : 0;
  const currentQuarter = isThisYear ? Math.floor(day(today).getMonth() / 3) + 1 : null;

  // Year so far: weeks given a focus, plans and days with every habit done.
  const focusCount = weeks.filter((w) => weekFocus[w.days[0]]).length;
  const fullDays = weeks
    .flatMap((w) => w.days)
    .filter((d) => d <= today && d.startsWith(String(year)) && habitsOn(d).length > 0 && doneOn(d) === habitsOn(d).length).length;

  const quarterRange = (q: number) => [`${year}-${String(q * 3 + 1).padStart(2, "0")}-01`, `${year}-${String(q * 3 + 3).padStart(2, "0")}-31`] as const;

  return (
    <div className="mx-auto max-w-[1500px]">
      {/* Header: year, this week, how far through it is */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link href={`/year-board?year=${year - 1}`} aria-label="Previous year" className="brut-border brut-shadow-sm brut-press flex h-8 w-8 items-center justify-center rounded-md bg-surface font-bold">
            ‹
          </Link>
          <h1 className="min-w-[5ch] text-center font-display text-3xl font-bold tracking-tight">{year}</h1>
          <Link href={`/year-board?year=${year + 1}`} aria-label="Next year" className="brut-border brut-shadow-sm brut-press flex h-8 w-8 items-center justify-center rounded-md bg-surface font-bold">
            ›
          </Link>
          {isThisYear && nowWeek ? (
            <Link href={`/year-board/week/${nowWeek.days[0]}`} className="brut-border brut-shadow-sm brut-press ml-2 rounded-md bg-yellow px-3 py-1.5 text-xs font-bold uppercase tracking-wide">
              Plan this week
            </Link>
          ) : (
            <Link href="/year-board" className="brut-border brut-shadow-sm brut-press ml-2 rounded-md bg-yellow px-3 py-1.5 text-xs font-bold uppercase tracking-wide">
              Back to {today.slice(0, 4)}
            </Link>
          )}
        </div>
        <Link href="/year-board/recap" className="text-xs font-bold uppercase tracking-wide text-blue hover:underline">
          Week &amp; month recap →
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-display text-sm font-bold">
          {isThisYear && nowWeek ? `Week ${nowWeek.number} of ${weeks.length}` : `${weeks.length} weeks`}
        </p>
        <div className="brut-border h-3 min-w-40 flex-1 overflow-hidden rounded-full bg-surface" aria-hidden>
          <div className="h-full bg-orange" style={{ width: `${gone}%` }} />
        </div>
        <p className="text-xs font-bold text-muted">
          {isThisYear ? `${daysLeft} days left · ${gone}% gone` : gone === 100 ? "Done" : "Ahead"}
        </p>
      </div>

      {/* From lg up the side and the wall each scroll on their own; the header above stays put. */}
      <div className="grid grid-cols-1 gap-5 lg:h-[calc(100dvh-9.5rem)] lg:min-h-[26rem] lg:grid-cols-[17rem_minmax(0,1fr)]">
        {/* On phones the aside dissolves: goals, then the wall, then filters and stats. */}
        <aside className="max-lg:contents lg:min-h-0 lg:space-y-5 lg:overflow-y-auto lg:overscroll-contain lg:pb-4 lg:pr-1">
          <GoalsPanel
            year={year}
            today={today}
            goals={goals}
            goalOptions={goalOptions}
            habits={habits.filter((h) => !h.endDate || h.endDate >= today)}
            habitsOn={habitsModuleOn}
            logs={logs}
            thisWeek={isThisYear ? nowWeek : null}
          />

          <section aria-label="Show areas" className="max-lg:order-3">
            <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Show</h2>
            <div className="flex flex-wrap gap-2">
              {AREAS.map((area) => {
                const off = hidden.includes(area.key);
                return (
                  <button
                    key={area.key}
                    type="button"
                    aria-pressed={!off}
                    onClick={() => setHidden((all) => (off ? all.filter((k) => k !== area.key) : [...all, area.key]))}
                    className={clsx(
                      "brut-border inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold",
                      off ? "bg-background text-muted line-through" : "bg-surface"
                    )}
                  >
                    <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: area.color }} />
                    {area.label}
                  </button>
                );
              })}
            </div>
          </section>

          <section aria-label="Year so far" className="max-lg:order-3 brut-border brut-shadow-sm rounded-lg bg-surface p-4">
            <h2 className="text-xs font-bold uppercase tracking-wide text-muted">{isThisYear ? "Year so far" : "The year"}</h2>
            <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
              {[
                ["Events", plans.length],
                ["Focused weeks", focusCount],
                ["All-habit days", fullDays],
              ].map(([label, value]) => (
                <div key={label}>
                  <dd className="font-display text-2xl font-bold">{value}</dd>
                  <dt className="text-[10px] font-bold uppercase leading-tight text-muted">{label}</dt>
                </div>
              ))}
            </dl>
          </section>
        </aside>

        {/* The wall: goal lanes, then quarters → months → weeks */}
        <div
          ref={wallRef}
          className="grid grid-cols-1 content-start gap-x-5 gap-y-5 max-lg:order-2 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pb-4 lg:pr-2 lg:pt-1 2xl:grid-cols-2"
        >
          <GoalLanes year={year} goals={goals} today={today} />

          {currentQuarter !== null && currentQuarter > 1 ? (
            <button
              type="button"
              onClick={() => setShowPast((shown) => !shown)}
              className="text-left text-xs font-bold uppercase tracking-wide text-blue hover:underline lg:hidden"
            >
              {showPast ? "Hide" : "Show"} Q1{currentQuarter > 2 ? `–Q${currentQuarter - 1}` : ""}
            </button>
          ) : null}
          {[0, 1, 2, 3].map((q) => {
            const [qFrom, qTo] = quarterRange(q);
            const quarterGoals = goals.filter((g) => runs(g, qFrom, qTo));
            return (
              <section
                key={q}
                aria-label={`Quarter ${q + 1}`}
                className={clsx(!showPast && currentQuarter !== null && q + 1 < currentQuarter && "max-lg:hidden")}
              >
                <h2 className="mb-2 flex flex-wrap items-center gap-1.5 font-display text-sm font-bold">
                  <span className={clsx("rounded px-1.5", currentQuarter === q + 1 ? "bg-orange text-white" : "bg-ink text-surface")}>Q{q + 1}</span>
                  <span className="text-muted">
                    {MONTHS[q * 3]} to {MONTHS[q * 3 + 2]}
                  </span>
                  {quarterGoals.map((goal) => (
                    <span key={goal.id} className="brut-border inline-flex min-w-0 max-w-full items-center gap-1 rounded-full bg-surface px-2 py-0 font-sans text-[11px] font-bold">
                      <span aria-hidden className="h-2 w-2 shrink-0 rounded-sm" style={{ background: areaOf(goal.area).color }} />
                      <span className="truncate">{goal.title}</span>
                    </span>
                  ))}
                </h2>
                <div className="space-y-1">
                  {[0, 1, 2].map((m) => {
                    const month = q * 3 + m;
                    return (
                      <div key={month} className="grid grid-cols-[2rem_minmax(0,1fr)] items-stretch gap-1.5">
                        <p className="flex items-center justify-center rounded-md bg-ink/5 font-display text-[10px] font-bold uppercase [writing-mode:vertical-rl] sm:[writing-mode:horizontal-tb]">
                          {MONTHS[month]}
                        </p>
                        <div className="grid grid-cols-5 gap-1 sm:gap-1.5">
                          {weeks
                            .filter((w) => w.month === month)
                            .map((w) => (
                              <WeekCard
                                key={w.number}
                                week={w}
                                today={today}
                                focus={weekFocus[w.days[0]]}
                                goals={goals.filter((g) => runs(g, w.days[0], w.days[6]))}
                                plansOn={plansOn}
                                habitShare={(d) => {
                                  const total = habitsOn(d).length;
                                  return total === 0 ? 0 : doneOn(d) / total;
                                }}
                              />
                            ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
          <p className="text-xs font-semibold text-muted 2xl:col-span-2">
            Weeks run Monday to Sunday. W1 is the week holding the year’s first Thursday, so it can start in late
            December. Colour is an event; green fill is how many habits were done that day; the stripe on top is the goals
            running that week. Click a week to plan it.
          </p>
        </div>
      </div>
    </div>
  );
}

/** Goals as bars from start to end month, so a Jan → Apr goal reads across Q1 into Q2. */
function GoalLanes({ year, goals, today }: { year: number; goals: GoalRow[]; today: string }) {
  if (goals.length === 0) return null;
  const col = (iso: string | null, edge: "start" | "end") => {
    if (!iso) return edge === "start" ? 1 : 13;
    if (iso < `${year}-01-01`) return 1;
    if (iso > `${year}-12-31`) return 13;
    return Number(iso.slice(5, 7)) + (edge === "end" ? 1 : 0);
  };
  const nowMonth = today.startsWith(String(year)) ? Number(today.slice(5, 7)) : null;
  return (
    <section aria-label="Goals this year" className="brut-border rounded-lg bg-surface p-3 2xl:col-span-2">
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Goals this year</h2>
      <div className="overflow-x-auto">
        <div className="grid min-w-[38rem] grid-cols-[10rem_repeat(12,minmax(0,1fr))] items-center gap-y-1.5">
          <span />
          {MONTHS.map((m, i) => (
            <span
              key={m}
              className={clsx(
                "border-b-[3px] border-ink pb-0.5 text-center text-[10px] font-bold uppercase",
                i % 3 === 0 ? "text-ink" : "text-muted",
                nowMonth === i + 1 && "bg-yellow/60"
              )}
            >
              {i % 3 === 0 ? `Q${i / 3 + 1}·` : ""}
              {m}
            </span>
          ))}
          {goals.map((goal) => {
            const color = areaOf(goal.area).color;
            const a = goal.startDate && goal.startDate >= `${year}-01-01` ? col(goal.startDate, "start") : 1;
            const b = col(goal.endDate, "end");
            return (
              <div key={goal.id} className="contents">
                <a href={`#goal-${goal.id}`} className="flex min-w-0 items-center gap-1.5 pr-2 text-xs font-bold hover:underline">
                  <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} />
                  <span className="truncate">{goal.title}</span>
                </a>
                <a
                  href={`#goal-${goal.id}`}
                  title={`${goal.title}: ${goal.startDate ? formatDateShort(goal.startDate) : "…"} → ${goal.endDate ? formatDateShort(goal.endDate) : "…"}`}
                  className="brut-border flex h-6 min-w-0 items-center overflow-hidden rounded-md px-2 text-[10px] font-bold text-white"
                  style={{ gridColumn: `${a + 1} / ${b + 1}`, background: color }}
                >
                  <span className="truncate">
                    {goal.habits.map((h) => `${h.title}${h.daysPerWeek ? ` ${h.daysPerWeek}×` : ""}`).join(" · ") || "No habit yet"}
                  </span>
                </a>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function WeekCard({
  week,
  today,
  focus,
  goals,
  plansOn,
  habitShare,
}: {
  week: BoardWeek;
  today: string;
  focus: string | undefined;
  goals: GoalRow[];
  plansOn: (date: string) => Plan[];
  habitShare: (date: string) => number;
}) {
  const isNow = week.days[0] <= today && week.days[6] >= today;
  const past = week.days[6] < today;
  return (
    <Link
      href={`/year-board/week/${week.days[0]}`}
      data-now={isNow || undefined}
      aria-label={`Week ${week.number}, ${range(week)}${focus ? `: ${focus}` : ""}`}
      className={clsx(
        "brut-border group relative flex min-w-0 flex-col gap-1 overflow-hidden rounded-md px-1.5 pb-1 pt-1.5 text-left transition-transform hover:-translate-y-0.5",
        isNow ? "brut-shadow-sm bg-yellow" : "bg-surface",
        past && !isNow && "opacity-75"
      )}
    >
      {goals.length > 0 ? (
        <span className="absolute inset-x-0 top-0 flex h-1" aria-hidden>
          {goals.map((g) => (
            <span key={g.id} className="flex-1" style={{ background: areaOf(g.area).color }} />
          ))}
        </span>
      ) : null}
      <span className="flex min-w-0 items-baseline justify-between gap-1">
        <span className="font-display text-[10px] font-bold sm:text-[11px]">
          W{week.number}
          {isNow ? <span className="ml-1 hidden rounded bg-ink px-1 text-[9px] text-surface sm:inline">NOW</span> : null}
        </span>
        <span className="hidden truncate text-[10px] font-semibold text-muted md:inline">{range(week)}</span>
      </span>
      <span className="grid grid-cols-7 gap-[2px]" aria-hidden>
        {week.days.map((d) => {
          const plan = plansOn(d)[0];
          const share = habitShare(d);
          return (
            <span
              key={d}
              className={clsx("relative h-4 overflow-hidden rounded-[2px] bg-ink/10 sm:h-5", d === today && "ring-2 ring-ink")}
              style={plan ? { background: areaOf(plan.area).color } : undefined}
            >
              {share > 0 ? (
                <span className="absolute inset-x-0 bottom-0 bg-green" style={{ height: `${Math.max(18, share * 100)}%`, opacity: plan ? 0.85 : 1 }} />
              ) : null}
            </span>
          );
        })}
      </span>
      <span className={clsx("truncate text-[10px] font-semibold leading-tight", focus ? "text-ink" : "text-transparent group-hover:text-muted")}>
        {focus ?? "+ plan"}
      </span>
    </Link>
  );
}

/** The main goals: each with its dates, area and the habits that drive it, plus a form to add one. */
function GoalsPanel({
  year,
  today,
  goals,
  goalOptions,
  habits,
  habitsOn,
  logs,
  thisWeek,
}: {
  year: number;
  today: string;
  goals: GoalRow[];
  goalOptions: { id: number; title: string }[];
  habits: Habit[];
  habitsOn: boolean;
  logs: Set<string>;
  thisWeek: BoardWeek | null;
}) {
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const runningNow = goals.filter((g) => runs(g, today, today)).length;
  const ordered = [...goals].sort((a, b) => Number(b.endDate !== null && b.endDate < today ? 0 : 1) - Number(a.endDate !== null && a.endDate < today ? 0 : 1));
  return (
    <section aria-label="Main goals" className="max-lg:order-1">
      <h2 className="text-xs font-bold uppercase tracking-wide text-muted">Main goals</h2>
      <p className="mb-2 text-[11px] font-semibold text-muted">
        Up to {MAX_ACTIVE_GOALS} at once, each driven by a habit you don’t skip. {runningNow}/{MAX_ACTIVE_GOALS} running now.
      </p>
      <div className="space-y-2.5">
        {ordered.map((goal) =>
          editing === goal.id ? (
            <GoalForm key={goal.id} year={year} today={today} goal={goal} goalOptions={goalOptions} habits={habits} habitsOn={habitsOn} onDone={() => setEditing(null)} />
          ) : (
            <GoalCard key={goal.id} goal={goal} today={today} habits={habits} habitsOn={habitsOn} logs={logs} thisWeek={thisWeek} onEdit={() => setEditing(goal.id)} />
          )
        )}
        {goals.length === 0 && editing !== "new" ? (
          <p className="brut-border rounded-lg border-dashed bg-surface p-3 text-xs font-semibold text-muted">
            What would make this year count? Name a goal, when it runs, and the habit that gets you there.
          </p>
        ) : null}
        {editing === "new" ? (
          <GoalForm year={year} today={today} goal={null} goalOptions={goalOptions} habits={habits} habitsOn={habitsOn} onDone={() => setEditing(null)} />
        ) : (
          <button type="button" onClick={() => setEditing("new")} className="text-xs font-bold uppercase tracking-wide text-blue hover:underline">
            + Main goal
          </button>
        )}
      </div>
    </section>
  );
}

function GoalCard({
  goal,
  today,
  habits,
  habitsOn,
  logs,
  thisWeek,
  onEdit,
}: {
  goal: GoalRow;
  today: string;
  habits: Habit[];
  habitsOn: boolean;
  logs: Set<string>;
  thisWeek: BoardWeek | null;
  onEdit: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [addingHabit, setAddingHabit] = useState(false);
  const color = areaOf(goal.area).color;
  const status = goal.endDate !== null && goal.endDate < today ? "Ended" : goal.startDate !== null && goal.startDate > today ? `From ${formatDateShort(goal.startDate)}` : "Now";
  const linkedIds = new Set(goal.habits.map((h) => h.id));
  return (
    <article id={`goal-${goal.id}`} className={clsx("brut-border scroll-mt-4 rounded-lg bg-surface p-2.5", status === "Now" && "brut-shadow-sm", status === "Ended" && "opacity-70")} style={{ borderLeft: `10px solid ${color}` }}>
      <p className="flex items-start justify-between gap-2">
        <span className="min-w-0">
          <span className="block text-[10px] font-bold uppercase tracking-wide" style={{ color }}>
            {areaOf(goal.area).label} · {status}
          </span>
          <span className="block font-display text-base font-bold leading-tight">{goal.title}</span>
          <span className="block text-[11px] font-semibold text-muted">
            {goal.startDate ? formatDateShort(goal.startDate) : "…"} → {goal.endDate ? formatDateShort(goal.endDate) : "…"}
          </span>
        </span>
        <span className="flex shrink-0 gap-1.5 text-xs">
          <button type="button" onClick={onEdit} className="font-bold text-blue hover:underline">
            Edit
          </button>
          <button
            type="button"
            aria-label={`Take ${goal.title} off the board`}
            disabled={isPending}
            onClick={() => {
              if (confirm(`Take “${goal.title}” off the board? The goal, its habits and its tasks stay.`)) startTransition(() => removeMainGoal(goal.id));
            }}
            className="text-muted hover:text-pink"
          >
            ✕
          </button>
        </span>
      </p>
      {habitsOn ? (
        <ul className="mt-2 space-y-1.5">
          {goal.habits.map((h) => {
            const done = thisWeek ? thisWeek.days.filter((d) => logs.has(`${h.id}:${d}`)) : [];
            const st = thisWeek && h.daysPerWeek && status === "Now" ? weekStatus(h.daysPerWeek, done, thisWeek.days, today) : null;
            return (
              <li key={h.id} className="rounded-md bg-background px-2 py-1.5">
                <p className="flex items-center justify-between gap-2 text-xs font-bold">
                  <span className="min-w-0 truncate">↻ {h.title}</span>
                  <button
                    type="button"
                    aria-label={`Unlink ${h.title}`}
                    disabled={isPending}
                    onClick={() => startTransition(() => unlinkGoalHabit(h.id))}
                    className="shrink-0 text-[10px] text-muted hover:text-pink"
                  >
                    ✕
                  </button>
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  <select
                    aria-label={`${h.title}: days a week`}
                    value={h.daysPerWeek ?? 5}
                    disabled={isPending}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      startTransition(() => setHabitWeeklyMin(h.id, value));
                    }}
                    className="brut-border rounded bg-surface px-1 py-0 text-[11px] font-bold"
                  >
                    {[5, 6, 7].map((n) => (
                      <option key={n} value={n}>
                        {n} days/wk
                      </option>
                    ))}
                  </select>
                  {st ? (
                    <span className={clsx("brut-border rounded-full px-1.5 text-[10px] font-bold uppercase", STATUS_STYLE[st].className)}>
                      {done.length}/{h.daysPerWeek} · {STATUS_STYLE[st].label}
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {habitsOn ? (
        addingHabit ? (
          <HabitPicker
            habits={habits.filter((h) => !linkedIds.has(h.id))}
            submitLabel="Add habit"
            onCancel={() => setAddingHabit(false)}
            onSubmit={async (formData) => {
              const result = await addGoalHabit(goal.id, formData);
              if (result.ok) setAddingHabit(false);
              return result;
            }}
          />
        ) : (
          <button type="button" onClick={() => setAddingHabit(true)} className="mt-1.5 text-[11px] font-bold uppercase tracking-wide text-blue hover:underline">
            + Habit
          </button>
        )
      ) : null}
    </article>
  );
}

/** Pick a habit (or name a new one) and its weekly minimum; used to add a habit to a goal. */
function HabitPicker({
  habits,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  habits: Habit[];
  submitLabel: string;
  onSubmit: (formData: FormData) => Promise<{ ok: true } | { ok: false; error: string }>;
  onCancel: () => void;
}) {
  const [habitId, setHabitId] = useState(habits.length > 0 ? "" : "new");
  const [days, setDays] = useState(5);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  return (
    <form
      className="mt-2 space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        formData.set("daysPerWeek", String(days));
        startTransition(async () => {
          const result = await onSubmit(formData);
          setError(result.ok ? null : result.error);
        });
      }}
    >
      <HabitFields habits={habits} habitId={habitId} setHabitId={setHabitId} days={days} setDays={setDays} optional={false} />
      {error ? (
        <p role="alert" className="text-xs font-bold text-pink">
          {error}
        </p>
      ) : null}
      <div className="flex gap-1.5">
        <Button type="submit" size="sm" variant="primary" disabled={isPending || !habitId}>
          {isPending ? "Saving…" : submitLabel}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function HabitFields({
  habits,
  habitId,
  setHabitId,
  days,
  setDays,
  optional,
}: {
  habits: Habit[];
  habitId: string;
  setHabitId: (value: string) => void;
  days: number;
  setDays: (value: number) => void;
  optional: boolean;
}) {
  return (
    <>
      <label className="block text-[11px] font-bold uppercase text-muted">
        The habit that drives it
        <select
          name="habitId"
          value={habitId}
          onChange={(event) => setHabitId(event.target.value)}
          className="brut-border mt-1 w-full rounded-md bg-surface px-2 py-1.5 text-sm font-bold normal-case text-ink"
        >
          <option value="" disabled={!optional}>
            {optional ? "None yet" : "Pick a habit…"}
          </option>
          {habits.map((h) => (
            <option key={h.id} value={h.id}>
              {h.title}
            </option>
          ))}
          <option value="new">+ New habit</option>
        </select>
      </label>
      {habitId === "new" ? <Input name="newHabit" maxLength={200} placeholder="e.g. Gym, AWS study 1h" className="!min-h-9 !py-1.5 text-sm" /> : null}
      {habitId ? (
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-muted">
          At least
          {[5, 6, 7].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={days === n}
              onClick={() => setDays(n)}
              className={clsx("brut-border rounded-md px-2 py-0.5 text-xs", days === n ? "bg-ink text-surface" : "bg-surface text-ink")}
            >
              {n}
            </button>
          ))}
          days a week
        </div>
      ) : null}
    </>
  );
}

/** Adds a main goal, or edits one: name, area, start and end dates, and (when adding) its first habit. */
function GoalForm({
  year,
  today,
  goal,
  goalOptions,
  habits,
  habitsOn,
  onDone,
}: {
  year: number;
  today: string;
  goal: GoalRow | null;
  goalOptions: { id: number; title: string }[];
  habits: Habit[];
  habitsOn: boolean;
  onDone: () => void;
}) {
  const thisYear = today.startsWith(String(year));
  const quarterEnd = (() => {
    const base = thisYear ? today : `${year}-01-01`;
    const q = Math.floor((Number(base.slice(5, 7)) - 1) / 3);
    return `${year}-${String(q * 3 + 3).padStart(2, "0")}-${q === 0 || q === 3 ? "31" : "30"}`;
  })();
  const [goalId, setGoalId] = useState<string>(goal ? String(goal.id) : "new");
  const [area, setArea] = useState<AreaKey>(goal ? (areaOf(goal.area).key as AreaKey) : "personal");
  const [habitId, setHabitId] = useState("");
  const [days, setDays] = useState(5);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  return (
    <form
      className="brut-border brut-shadow-sm space-y-2 rounded-lg bg-surface p-3"
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        formData.set("goalId", goalId);
        formData.set("area", area);
        formData.set("daysPerWeek", String(days));
        startTransition(async () => {
          const result = await saveMainGoal(formData);
          if (result.ok) onDone();
          else setError(result.error);
        });
      }}
    >
      <p className="text-xs font-bold uppercase tracking-wide">{goal ? "Edit goal" : "New main goal"}</p>
      {!goal && goalOptions.length > 0 ? (
        <label className="block text-[11px] font-bold uppercase text-muted">
          Goal
          <select
            value={goalId}
            onChange={(event) => setGoalId(event.target.value)}
            className="brut-border mt-1 w-full rounded-md bg-surface px-2 py-1.5 text-sm font-bold normal-case text-ink"
          >
            <option value="new">+ New goal</option>
            {goalOptions.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {goalId === "new" || goal ? (
        <Input name="title" maxLength={200} defaultValue={goal?.title ?? ""} placeholder="e.g. AWS certification, Lose 6 kg" className="!min-h-9 !py-1.5 text-sm" autoFocus={!goal} />
      ) : null}
      <div className="flex flex-wrap gap-1">
        {AREAS.filter((a) => a.key !== "travel").map((a) => (
          <button
            key={a.key}
            type="button"
            aria-pressed={area === a.key}
            onClick={() => setArea(a.key)}
            className={clsx("brut-border inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold", area === a.key ? "bg-ink text-surface" : "bg-surface")}
          >
            <span aria-hidden className="h-2 w-2 rounded-sm" style={{ background: a.color }} />
            {a.key === "work" ? "Career" : a.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] font-bold uppercase text-muted">
          From
          <Input type="date" name="startDate" required defaultValue={goal?.startDate ?? (thisYear ? today : `${year}-01-01`)} className="!min-h-9 !px-2 !py-1 text-xs" />
        </label>
        <label className="text-[11px] font-bold uppercase text-muted">
          To
          <Input type="date" name="endDate" required defaultValue={goal?.endDate ?? quarterEnd} className="!min-h-9 !px-2 !py-1 text-xs" />
        </label>
      </div>
      {!goal && habitsOn ? <HabitFields habits={habits} habitId={habitId} setHabitId={setHabitId} days={days} setDays={setDays} optional /> : null}
      {error ? (
        <p role="alert" className="text-xs font-bold text-pink">
          {error}
        </p>
      ) : null}
      <div className="flex gap-1.5">
        <Button type="submit" size="sm" variant="primary" disabled={isPending}>
          {isPending ? "Saving…" : goal ? "Save" : "Add goal"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
