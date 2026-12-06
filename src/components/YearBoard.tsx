"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import { Button, Input } from "@/components/ui";
import { addMainGoal, createYearPlan, deleteYearPlan, removeMainGoal, setMainGoalDays, setWeekFocus } from "@/lib/actions/year";
import { toggleHabitLog } from "@/lib/actions/habits";
import { AREAS, MAX_QUARTER_GOALS, areaOf, quarterKey, type AreaKey, type BoardWeek } from "@/lib/yearBoard";
import { weekStatus, type WeekStatus } from "@/lib/weekStatus";

type Plan = { id: number; title: string; startDate: string; endDate: string; area: string };
type Habit = { id: number; title: string; endDate: string | null };
export type MainGoalRow = {
  id: number;
  quarter: string;
  roadmapId: number;
  title: string;
  habitId: number | null;
  habitTitle: string | null;
  daysPerWeek: number;
};

const STATUS_STYLE: Record<WeekStatus, { label: string; className: string }> = {
  kept: { label: "Kept", className: "bg-green text-white" },
  "on track": { label: "On track", className: "bg-surface text-ink" },
  "every day": { label: "Every day now", className: "bg-yellow text-ink" },
  missed: { label: "Missed", className: "bg-pink text-white" },
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const day = (iso: string) => new Date(`${iso}T00:00:00`);
const short = (iso: string) => `${MONTHS[day(iso).getMonth()]} ${day(iso).getDate()}`;
function range(week: BoardWeek) {
  const [a, b] = [week.days[0], week.days[6]];
  return day(a).getMonth() === day(b).getMonth() ? `${short(a)}–${day(b).getDate()}` : `${short(a)} – ${short(b)}`;
}

export function YearBoard({
  year,
  today,
  weeks,
  plans,
  mainGoals,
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
  mainGoals: MainGoalRow[];
  /** Every Goal the person has, to pick a main goal from. */
  goalOptions: { id: number; title: string }[];
  habitsOn: boolean;
  weekFocus: Record<string, string>;
  habits: Habit[];
  /** "habitId:yyyy-MM-dd" for every check-in in the year. */
  habitLogs: string[];
}) {
  const [hidden, setHidden] = useState<AreaKey[]>([]);
  const [openWeek, setOpenWeek] = useState<number | null>(null);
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
  const [logs, toggleLog] = useOptimistic(new Set(habitLogs), (set, change: { key: string; on: boolean }) => {
    const next = new Set(set);
    if (change.on) next.add(change.key);
    else next.delete(change.key);
    return next;
  });
  const [, startTransition] = useTransition();
  const tick = (habitId: number, date: string, on: boolean) =>
    startTransition(async () => {
      toggleLog({ key: `${habitId}:${date}`, on });
      await toggleHabitLog(habitId, date, on);
    });

  const shownPlans = plans.filter((plan) => !hidden.includes(areaOf(plan.area).key));
  const plansOn = (date: string) => shownPlans.filter((plan) => plan.startDate <= date && plan.endDate >= date);
  const habitsOn = (date: string) => habits.filter((h) => !h.endDate || h.endDate >= date);
  const doneOn = (date: string) => habitsOn(date).filter((h) => logs.has(`${h.id}:${date}`)).length;
  const goalsOf = (quarter: string) => mainGoals.filter((g) => g.quarter === quarter);
  /** How a main goal's habit stands in a given week. */
  const statusIn = (goal: MainGoalRow, week: BoardWeek) =>
    goal.habitId === null
      ? null
      : weekStatus(goal.daysPerWeek, week.days.filter((d) => logs.has(`${goal.habitId}:${d}`)), week.days, today);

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

  const week = openWeek !== null ? weeks.find((w) => w.number === openWeek) ?? null : null;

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
            <Button type="button" size="sm" variant="yellow" className="ml-2" onClick={() => setOpenWeek(nowWeek.number)}>
              This week
            </Button>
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

      {plans.length === 0 && Object.keys(weekFocus).length === 0 ? (
        <div className="brut-border brut-shadow mb-6 flex flex-wrap items-center justify-between gap-4 rounded-lg bg-yellow/40 p-5">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold">{year} is a blank wall. Fill it in.</h2>
            <p className="mt-1 text-sm font-medium">
              Start with the big rocks: trips, exams, launches, birthdays. Then pick one or two goals for the quarter and
              give each week a line of focus. Tap any week to begin.
            </p>
          </div>
          {nowWeek ? (
            <Button type="button" variant="primary" onClick={() => setOpenWeek(nowWeek.number)}>
              Plan this week
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* From lg up the side and the wall each scroll on their own; the header above stays put. */}
      <div className="grid grid-cols-1 gap-5 lg:h-[calc(100dvh-9.5rem)] lg:min-h-[26rem] lg:grid-cols-[15rem_minmax(0,1fr)]">
        {/* Side: quarter goals, area filter, year so far */}
        {/* On phones the aside dissolves: this quarter's goals, then the wall, then filters and stats. */}
        <aside className="max-lg:contents lg:min-h-0 lg:space-y-5 lg:overflow-y-auto lg:overscroll-contain lg:pb-4 lg:pr-1">
          <section aria-label="Main goals" className="max-lg:order-1">
            <h2 className="text-xs font-bold uppercase tracking-wide text-muted">Main goals</h2>
            <p className="mb-2 text-[11px] font-semibold text-muted">
              Up to {MAX_QUARTER_GOALS} a quarter, each kept alive by a habit you don’t skip.
            </p>
            <div className="space-y-3">
              {[1, 2, 3, 4].map((q) => (
                <div key={`${year}-${q}`} className={clsx(currentQuarter !== null && q !== currentQuarter && "max-lg:hidden")}>
                  <QuarterGoals
                    quarter={quarterKey(year, q)}
                    label={`Q${q} · ${MONTHS[(q - 1) * 3]}–${MONTHS[(q - 1) * 3 + 2]}`}
                    status={currentQuarter === null ? null : q < currentQuarter ? "Done" : q === currentQuarter ? "Now" : null}
                    goals={goalsOf(quarterKey(year, q))}
                    goalOptions={goalOptions}
                    habits={habits}
                    habitsOn={habitsModuleOn}
                    thisWeek={currentQuarter === q && nowWeek ? (goal) => statusIn(goal, nowWeek) : null}
                    weekDone={(goal) =>
                      nowWeek && goal.habitId !== null ? nowWeek.days.filter((d) => logs.has(`${goal.habitId}:${d}`)).length : 0
                    }
                  />
                </div>
              ))}
            </div>
          </section>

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

          <section aria-label="Year so far" className="max-lg:order-3brut-border brut-shadow-sm rounded-lg bg-surface p-4">
            <h2 className="text-xs font-bold uppercase tracking-wide text-muted">{isThisYear ? "Year so far" : "The year"}</h2>
            <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
              {[
                ["Plans", plans.length],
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

        {/* The wall: quarters → months → weeks */}
        <div
          ref={wallRef}
          className="grid grid-cols-1 content-start gap-x-5 gap-y-5 max-lg:order-2 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pb-4 lg:pr-2 lg:pt-1 2xl:grid-cols-2"
        >
          {currentQuarter !== null && currentQuarter > 1 ? (
            <button
              type="button"
              onClick={() => setShowPast((shown) => !shown)}
              className="text-left text-xs font-bold uppercase tracking-wide text-blue hover:underline lg:hidden"
            >
              {showPast ? "Hide" : "Show"} Q1{currentQuarter > 2 ? `–Q${currentQuarter - 1}` : ""}
            </button>
          ) : null}
          {[0, 1, 2, 3].map((q) => (
            <section
              key={q}
              aria-label={`Quarter ${q + 1}`}
              className={clsx(!showPast && currentQuarter !== null && q + 1 < currentQuarter && "max-lg:hidden")}
            >
              <h2 className="mb-2 flex items-baseline gap-2 font-display text-sm font-bold">
                <span className={clsx("rounded px-1.5", currentQuarter === q + 1 ? "bg-orange text-white" : "bg-ink text-surface")}>Q{q + 1}</span>
                <span className="text-muted">
                  {MONTHS[q * 3]} to {MONTHS[q * 3 + 2]}
                </span>
              </h2>
              {goalsOf(quarterKey(year, q + 1)).length > 0 ? (
                <ol className="mb-2 flex flex-wrap gap-1.5">
                  {goalsOf(quarterKey(year, q + 1)).map((goal, i) => (
                    <li key={goal.id} className="brut-border flex min-w-0 max-w-full items-center gap-1.5 rounded-full bg-surface px-2.5 py-0.5 text-xs font-bold">
                      <span className="text-orange">{i + 1}</span>
                      <span className="truncate">{goal.title}</span>
                      {goal.habitTitle ? (
                        <span className="shrink-0 font-semibold text-muted">
                          · {goal.habitTitle} {goal.daysPerWeek}/wk
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ol>
              ) : null}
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
                              plansOn={plansOn}
                              habitShare={(d) => {
                                const total = habitsOn(d).length;
                                return total === 0 ? 0 : doneOn(d) / total;
                              }}
                              onOpen={() => setOpenWeek(w.number)}
                            />
                          ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
          <p className="text-xs font-semibold text-muted 2xl:col-span-2">
            Weeks run Monday to Sunday. W1 is the week holding the year’s first Thursday, so it can start in late
            December. Colour is a plan; green fill is how many habits were done that day.
          </p>
        </div>
      </div>

      {week ? (
        <WeekPanel
          key={week.number}
          week={week}
          total={weeks.length}
          today={today}
          focus={weekFocus[week.days[0]] ?? ""}
          plans={plans}
          habits={habits}
          goals={mainGoals.filter((g) => g.quarter === quarterKey(year, Math.floor(weeks[week.number - 1].month / 3) + 1))}
          statusOf={(goal) => statusIn(goal, week)}
          isDone={(habitId, date) => logs.has(`${habitId}:${date}`)}
          onTick={tick}
          onMove={(by) => {
            const next = week.number + by;
            if (next >= 1 && next <= weeks.length) setOpenWeek(next);
          }}
          onClose={() => setOpenWeek(null)}
        />
      ) : null}
    </div>
  );
}

function WeekCard({
  week,
  today,
  focus,
  plansOn,
  habitShare,
  onOpen,
}: {
  week: BoardWeek;
  today: string;
  focus: string | undefined;
  plansOn: (date: string) => Plan[];
  habitShare: (date: string) => number;
  onOpen: () => void;
}) {
  const isNow = week.days[0] <= today && week.days[6] >= today;
  const past = week.days[6] < today;
  return (
    <button
      type="button"
      onClick={onOpen}
      data-now={isNow || undefined}
      aria-label={`Week ${week.number}, ${range(week)}${focus ? `: ${focus}` : ""}`}
      className={clsx(
        "brut-border group flex min-w-0 flex-col gap-1 rounded-md px-1.5 py-1 text-left transition-transform hover:-translate-y-0.5",
        isNow ? "brut-shadow-sm bg-yellow" : "bg-surface",
        past && !isNow && "opacity-75"
      )}
    >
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
        {focus ?? "+ focus"}
      </span>
    </button>
  );
}

function QuarterGoals({
  quarter,
  label,
  status,
  goals,
  goalOptions,
  habits,
  habitsOn,
  thisWeek,
  weekDone,
}: {
  quarter: string;
  label: string;
  status: "Done" | "Now" | null;
  goals: MainGoalRow[];
  goalOptions: { id: number; title: string }[];
  habits: Habit[];
  habitsOn: boolean;
  /** This week's status per goal, for the current quarter only. */
  thisWeek: ((goal: MainGoalRow) => WeekStatus | null) | null;
  weekDone: (goal: MainGoalRow) => number;
}) {
  const [adding, setAdding] = useState(false);
  const [goalId, setGoalId] = useState(goalOptions.length > 0 ? "" : "new");
  const [habitId, setHabitId] = useState(habits.length > 0 ? "" : "new");
  const [days, setDays] = useState(5);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const taken = new Set(goals.map((g) => g.roadmapId));

  return (
    <div
      className={clsx(
        "brut-border rounded-lg bg-surface p-3",
        status === "Now" ? "brut-shadow-sm border-[3px]" : status === "Done" && "opacity-80"
      )}
    >
      <p className="mb-2 flex items-baseline justify-between gap-2 text-sm font-bold">
        {label}
        <span className="text-[11px] font-bold uppercase text-muted">{status}</span>
      </p>

      {goals.length > 0 ? (
        <ol className="space-y-2">
          {goals.map((goal, i) => {
            const st = thisWeek?.(goal) ?? null;
            return (
              <li key={goal.id} className="rounded-md bg-background p-2">
                <p className="flex items-start gap-2 text-sm font-bold">
                  <span className="font-display text-orange">{i + 1}</span>
                  <span className="min-w-0 flex-1">{goal.title}</span>
                  <button
                    type="button"
                    aria-label={`Take ${goal.title} off ${label}`}
                    disabled={isPending}
                    onClick={() => {
                      if (confirm(`Take “${goal.title}” off this quarter? The goal and its habit stay.`)) {
                        startTransition(() => removeMainGoal(goal.id));
                      }
                    }}
                    className="text-xs text-muted hover:text-pink"
                  >
                    ✕
                  </button>
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 pl-4 text-[11px] font-semibold">
                  <span className="text-muted">{goal.habitTitle ?? "No habit yet"}</span>
                  <select
                    aria-label={`${goal.title}: days a week`}
                    value={goal.daysPerWeek}
                    disabled={isPending}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      startTransition(() => setMainGoalDays(goal.id, value));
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
                      {weekDone(goal)}/{goal.daysPerWeek} · {STATUS_STYLE[st].label}
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-xs font-semibold text-muted">What would make this quarter count?</p>
      )}

      {goals.length < MAX_QUARTER_GOALS && status !== "Done" ? (
        adding ? (
          <form
            className="mt-3 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const formData = new FormData(event.currentTarget);
              formData.set("daysPerWeek", String(days));
              startTransition(async () => {
                const result = await addMainGoal(quarter, formData);
                if (result.ok) {
                  setAdding(false);
                  setError(null);
                } else setError(result.error);
              });
            }}
          >
            <label className="block text-[11px] font-bold uppercase text-muted">
              Goal
              <select
                name="goalId"
                value={goalId}
                onChange={(event) => setGoalId(event.target.value)}
                className="brut-border mt-1 w-full rounded-md bg-surface px-2 py-1.5 text-sm font-bold normal-case text-ink"
              >
                <option value="" disabled>
                  Pick a goal…
                </option>
                {goalOptions
                  .filter((g) => !taken.has(g.id))
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                <option value="new">+ New goal</option>
              </select>
            </label>
            {goalId === "new" ? (
              <Input name="newGoal" maxLength={200} placeholder="e.g. Get fit, German B1" className="!min-h-9 !py-1.5 text-sm" autoFocus />
            ) : null}
            {habitsOn ? (
              <>
                <label className="block text-[11px] font-bold uppercase text-muted">
                  The habit that keeps it alive
                  <select
                    name="habitId"
                    value={habitId}
                    onChange={(event) => setHabitId(event.target.value)}
                    className="brut-border mt-1 w-full rounded-md bg-surface px-2 py-1.5 text-sm font-bold normal-case text-ink"
                  >
                    <option value="" disabled>
                      Pick a habit…
                    </option>
                    {habits.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.title}
                      </option>
                    ))}
                    <option value="new">+ New habit</option>
                  </select>
                </label>
                {habitId === "new" ? (
                  <Input name="newHabit" maxLength={200} placeholder="e.g. Walk 30 min, Duolingo" className="!min-h-9 !py-1.5 text-sm" />
                ) : null}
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
              </>
            ) : null}
            {error ? (
              <p role="alert" className="text-xs font-bold text-pink">
                {error}
              </p>
            ) : null}
            <div className="flex gap-1.5">
              <Button type="submit" size="sm" variant="primary" disabled={isPending || !goalId || (habitsOn && !habitId)}>
                {isPending ? "Adding…" : "Add"}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="mt-2 text-xs font-bold uppercase tracking-wide text-blue hover:underline"
          >
            + Main goal ({goals.length}/{MAX_QUARTER_GOALS})
          </button>
        )
      ) : null}
    </div>
  );
}

function WeekPanel({
  week,
  total,
  today,
  focus,
  plans,
  habits,
  goals,
  statusOf,
  isDone,
  onTick,
  onMove,
  onClose,
}: {
  week: BoardWeek;
  total: number;
  today: string;
  focus: string;
  plans: Plan[];
  habits: Habit[];
  /** The quarter's main goals: their habits come first, with the weekly minimum. */
  goals: MainGoalRow[];
  statusOf: (goal: MainGoalRow) => WeekStatus | null;
  isDone: (habitId: number, date: string) => boolean;
  onTick: (habitId: number, date: string, on: boolean) => void;
  onMove: (by: number) => void;
  onClose: () => void;
}) {
  const savedFocus = useRef(focus);
  const [focusState, setFocusState] = useState<string | null>(null);
  const [start, setStart] = useState(week.days.includes(today) ? today : week.days[0]);
  const [end, setEnd] = useState(start);
  const [area, setArea] = useState<AreaKey>("work");
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const saveFocus = async (text: string) => {
    if (text.trim() === savedFocus.current.trim()) return;
    setFocusState("Saving…");
    const result = await setWeekFocus(week.days[0], text);
    if (result.ok) savedFocus.current = text;
    setFocusState(result.ok ? "✓ Saved" : result.error);
  };

  // Tap a day to start; tap a later one to stretch the plan to it; tap again to start over.
  const pickDay = (d: string) => {
    if (start === end && d > start) setEnd(d);
    else {
      setStart(d);
      setEnd(d);
    }
  };

  const weekPlans = plans.filter((p) => p.startDate <= week.days[6] && p.endDate >= week.days[0]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/50" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Week ${week.number}`}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
        className="brut-border h-full w-full max-w-md overflow-y-auto border-y-0 border-r-0 bg-surface p-5 shadow-2xl"
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-muted">
              Week {week.number} of {total}
            </p>
            <h2 className="font-display text-2xl font-bold">{range(week)}</h2>
          </div>
          <div className="flex gap-1.5">
            <Button type="button" size="sm" aria-label="Previous week" onClick={() => onMove(-1)}>‹</Button>
            <Button type="button" size="sm" aria-label="Next week" onClick={() => onMove(1)}>›</Button>
            <Button type="button" size="sm" aria-label="Close" onClick={onClose} autoFocus>✕</Button>
          </div>
        </div>

        <label className="block">
          <span className="mb-1 flex justify-between text-xs font-bold uppercase tracking-wide text-muted">
            Week focus · shows on the board
            {focusState ? <span>{focusState}</span> : null}
          </span>
          <Input
            defaultValue={focus}
            maxLength={200}
            placeholder="What is this week about?"
            onBlur={(event) => saveFocus(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
          />
        </label>

        {habits.length > 0 ? (
          <section className="mt-6" aria-label="Habits this week">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Habits this week</h3>
            <div className="space-y-2">
              {[
                ...habits.filter((h) => goals.some((g) => g.habitId === h.id)),
                ...habits.filter((h) => !goals.some((g) => g.habitId === h.id)),
              ].map((h) => {
                const done = week.days.filter((d) => isDone(h.id, d)).length;
                const goal = goals.find((g) => g.habitId === h.id);
                const st = goal ? statusOf(goal) : null;
                return (
                  <div key={h.id} className="grid grid-cols-[minmax(0,1fr)_auto_2.5rem] items-center gap-2">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold">{h.title}</span>
                      {goal ? (
                        <span className="block truncate text-[10px] font-bold uppercase text-muted">
                          ★ {goal.title} · min {goal.daysPerWeek}
                          {st ? <span className={clsx("ml-1 rounded px-1", STATUS_STYLE[st].className)}>{STATUS_STYLE[st].label}</span> : null}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex gap-1">
                      {week.days.map((d, i) => {
                        const on = isDone(h.id, d);
                        const future = d > today;
                        return (
                          <button
                            key={d}
                            type="button"
                            disabled={future}
                            aria-pressed={on}
                            aria-label={`${h.title}, ${WEEKDAYS[i]} ${short(d)}`}
                            onClick={() => onTick(h.id, d, !on)}
                            className={clsx(
                              "brut-border flex h-8 w-8 items-center justify-center rounded-md text-[10px] font-bold disabled:opacity-30",
                              on ? "bg-green text-white" : "bg-background text-muted"
                            )}
                          >
                            {on ? "✓" : WEEKDAYS[i][0]}
                          </button>
                        );
                      })}
                    </span>
                    <span className="text-right text-xs font-bold text-muted">
                      {done}/{goal ? goal.daysPerWeek : 7}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        <form
          className="brut-border mt-6 rounded-lg bg-background p-4"
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData();
            formData.set("title", title);
            formData.set("startDate", start);
            formData.set("endDate", end);
            formData.set("area", area);
            startTransition(async () => {
              const result = await createYearPlan(formData);
              if (result.ok) {
                setTitle("");
                setError(null);
              } else setError(result.error);
            });
          }}
        >
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Add a plan</h3>
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            placeholder="e.g. Dentist, Ship v2, Pune trip"
          />
          <p className="mt-3 text-xs font-semibold text-muted">
            When: <b className="text-ink">{start === end ? short(start) : `${short(start)} → ${short(end)}`}</b> · tap a
            later day to make it a range
          </p>
          <div className="mt-2 grid grid-cols-7 gap-1">
            {week.days.map((d, i) => (
              <button
                key={d}
                type="button"
                onClick={() => pickDay(d)}
                aria-pressed={d >= start && d <= end}
                className={clsx(
                  "brut-border rounded-md py-1.5 text-xs font-bold",
                  d >= start && d <= end ? "bg-ink text-surface" : "bg-surface"
                )}
              >
                {WEEKDAYS[i]}
              </button>
            ))}
          </div>
          <label className="mt-2 flex items-center gap-2 text-xs font-semibold text-muted">
            Runs past this week? Until
            <input
              type="date"
              value={end}
              min={start}
              onChange={(event) => event.target.value && setEnd(event.target.value)}
              className="brut-border rounded-md bg-surface px-2 py-1 text-xs font-bold text-ink"
            />
          </label>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {AREAS.map((a) => (
              <button
                key={a.key}
                type="button"
                aria-pressed={area === a.key}
                onClick={() => setArea(a.key)}
                className={clsx(
                  "brut-border inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold",
                  area === a.key ? "bg-ink text-surface" : "bg-surface"
                )}
              >
                <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: a.color }} />
                {a.label}
              </button>
            ))}
          </div>
          {error ? (
            <p role="alert" className="mt-2 text-xs font-bold text-pink">
              {error}
            </p>
          ) : null}
          <Button type="submit" variant="primary" className="mt-3 w-full" disabled={isPending || !title.trim()}>
            {isPending ? "Adding…" : "Add plan"}
          </Button>
        </form>

        <ul className="mt-6 divide-y divide-ink/10">
          {week.days.map((d, i) => {
            const onDay = weekPlans.filter((p) => p.startDate <= d && p.endDate >= d);
            return (
              <li key={d} className="flex gap-3 py-2.5">
                <span
                  className={clsx(
                    "flex w-12 shrink-0 flex-col items-center rounded-md py-1 text-[10px] font-bold uppercase",
                    d === today ? "bg-yellow" : "bg-background"
                  )}
                >
                  {WEEKDAYS[i]}
                  <span className="font-display text-lg leading-none">{day(d).getDate()}</span>
                </span>
                <div className="min-w-0 flex-1 space-y-1 self-center">
                  {onDay.length === 0 ? (
                    <p className="text-sm text-muted">Nothing planned</p>
                  ) : (
                    onDay.map((p) => (
                      <p key={p.id} className="flex items-center gap-2 text-sm font-bold">
                        <span aria-hidden className="h-3 w-3 shrink-0 rounded-sm" style={{ background: areaOf(p.area).color }} />
                        <span className="min-w-0 flex-1 truncate">
                          {p.title}
                          {p.startDate !== p.endDate ? (
                            <span className="ml-1 text-xs font-semibold text-muted">
                              {short(p.startDate)} → {short(p.endDate)}
                            </span>
                          ) : null}
                        </span>
                        <button
                          type="button"
                          aria-label={`Delete ${p.title}`}
                          onClick={() => {
                            if (confirm(`Delete “${p.title}”?`)) startTransition(() => deleteYearPlan(p.id));
                          }}
                          className="h-7 w-7 shrink-0 text-muted hover:text-pink"
                        >
                          ✕
                        </button>
                      </p>
                    ))
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
