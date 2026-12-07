"use client";

import Link from "next/link";
import { useOptimistic, useRef, useState, useTransition } from "react";
import clsx from "clsx";
import { toggleHabitLog } from "@/lib/actions/habits";
import {
  addPlanLine,
  deletePlanTask,
  deleteYearPlan,
  movePlanItem,
  setPlanItemDone,
  setWeekFocus,
  type PlanItemKind,
} from "@/lib/actions/year";
import { formatDateShort } from "@/lib/format";
import type { GoalRow } from "@/lib/mainGoals";
import { parsePlanLine } from "@/lib/telegram/parse";
import { weekStatus, type WeekStatus } from "@/lib/weekStatus";
import { areaOf } from "@/lib/yearBoard";

export type PlanItem = {
  key: string;
  kind: PlanItemKind;
  id: number;
  title: string;
  /** null: on the Unplanned pile. */
  date: string | null;
  done: boolean;
  /** The goal or project it belongs to. */
  label: string | null;
  area: string | null;
  href: string | null;
};

type Event = { id: number; title: string; startDate: string; endDate: string; area: string };
type Habit = { id: number; title: string; endDate: string | null; roadmapId: number | null; daysPerWeek: number | null };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const STATUS: Record<WeekStatus, { label: string; className: string }> = {
  kept: { label: "Kept", className: "bg-green text-white" },
  "on track": { label: "On track", className: "bg-surface text-ink" },
  "every day": { label: "Every day now", className: "bg-yellow text-ink" },
  missed: { label: "Missed", className: "bg-pink text-white" },
};

/** Two letters for a habit's tick button: "Walk daily" → WD, "DMP" → DM. */
function initials(title: string) {
  const words = title.split(/[^\p{L}]+/u).filter(Boolean);
  if (words.length === 0) return title.slice(0, 2).toUpperCase();
  return (words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[1][0]).toUpperCase();
}

type ItemChange = { type: "move"; key: string; date: string | null } | { type: "done"; key: string; done: boolean } | { type: "drop"; key: string };

export function WeekPlanner({
  start,
  days,
  today,
  weekNumber,
  weekYear,
  month,
  prevStart,
  nextStart,
  focus,
  goals,
  items: serverItems,
  events,
  habits,
  habitLogs,
  habitsOn,
}: {
  start: string;
  days: string[];
  today: string;
  weekNumber: number;
  weekYear: number;
  month: number;
  prevStart: string;
  nextStart: string;
  focus: string;
  goals: GoalRow[];
  items: PlanItem[];
  events: Event[];
  habits: Habit[];
  habitLogs: string[];
  habitsOn: boolean;
}) {
  const [, startTransition] = useTransition();
  const [items, changeItems] = useOptimistic(serverItems, (list, change: ItemChange) =>
    change.type === "drop"
      ? list.filter((i) => i.key !== change.key)
      : list.map((i) =>
          i.key !== change.key ? i : change.type === "move" ? { ...i, date: change.date } : { ...i, done: change.done }
        )
  );
  const [logs, toggleLog] = useOptimistic(new Set(habitLogs), (set, change: { key: string; on: boolean }) => {
    const next = new Set(set);
    if (change.on) next.add(change.key);
    else next.delete(change.key);
    return next;
  });

  const move = (item: PlanItem, date: string | null) => {
    if (item.date === date) return;
    startTransition(async () => {
      changeItems({ type: "move", key: item.key, date });
      await movePlanItem(item.kind, item.id, date);
    });
  };
  const setDone = (item: PlanItem, done: boolean) =>
    startTransition(async () => {
      changeItems({ type: "done", key: item.key, done });
      await setPlanItemDone(item.kind, item.id, done);
    });
  const remove = (item: PlanItem) =>
    startTransition(async () => {
      changeItems({ type: "drop", key: item.key });
      await deletePlanTask(item.id);
    });
  const tick = (habitId: number, date: string, on: boolean) =>
    startTransition(async () => {
      toggleLog({ key: `${habitId}:${date}`, on });
      await toggleHabitLog(habitId, date, on);
    });

  // Goal habits first; habits that ended before a day can't be ticked on it.
  const goalHabitIds = new Set(goals.flatMap((g) => g.habits.map((h) => h.id)));
  const orderedHabits = habitsOn
    ? [...habits.filter((h) => goalHabitIds.has(h.id)), ...habits.filter((h) => !goalHabitIds.has(h.id))]
    : [];
  const areaOfHabit = (h: Habit) => goals.find((g) => g.id === h.roadmapId)?.area ?? null;

  const isThisWeek = days[0] <= today && days[6] >= today;
  const range = `${MONTHS[Number(days[0].slice(5, 7)) - 1]} ${Number(days[0].slice(8))} – ${
    days[0].slice(5, 7) === days[6].slice(5, 7) ? "" : `${MONTHS[Number(days[6].slice(5, 7)) - 1]} `
  }${Number(days[6].slice(8))}`;
  const unplanned = items.filter((i) => i.date === null);
  const off = items.filter((i) => i.date !== null && (i.date < days[0] || i.date > days[6]));

  return (
    <div className="mx-auto max-w-[1500px]">
      {/* Where we are, and the week's one line */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/year-board?year=${weekYear}`} className="text-xs font-bold uppercase tracking-wide text-blue hover:underline">
            ← {weekYear} · Q{Math.floor(month / 3) + 1} · {MONTH_NAMES[month]} · Week {weekNumber}
          </Link>
          <div className="mt-1 flex items-center gap-2">
            <Link href={`/year-board/week/${prevStart}`} aria-label="Previous week" className="brut-border brut-shadow-sm brut-press flex h-8 w-8 items-center justify-center rounded-md bg-surface font-bold">
              ‹
            </Link>
            <h1 className="font-display text-3xl font-bold tracking-tight">{range}</h1>
            <Link href={`/year-board/week/${nextStart}`} aria-label="Next week" className="brut-border brut-shadow-sm brut-press flex h-8 w-8 items-center justify-center rounded-md bg-surface font-bold">
              ›
            </Link>
            {!isThisWeek ? (
              <Link href="/year-board/week/this" className="brut-border brut-shadow-sm brut-press ml-1 rounded-md bg-yellow px-2.5 py-1 text-xs font-bold uppercase tracking-wide">
                This week
              </Link>
            ) : null}
          </div>
        </div>
        <FocusField start={start} initial={focus} />
      </div>

      <GoalStrip goals={goals} days={days} today={today} logs={logs} />

      <AddBox start={start} today={today} />

      <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-[13rem_minmax(0,1fr)]">
        {/* Unplanned: anything without a day */}
        <DropZone
          date={null}
          items={items}
          onDrop={move}
          className="brut-border self-start rounded-lg border-dashed bg-surface p-2.5"
        >
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">Unplanned · drag onto a day</p>
          <div className="space-y-1.5">
            {unplanned.length === 0 ? (
              <p className="text-xs font-semibold text-muted">Empty. Anything you add without a day lands here.</p>
            ) : (
              unplanned.map((item) => <ItemRow key={item.key} item={item} days={days} onMove={move} onDone={setDone} onDelete={remove} />)
            )}
          </div>
        </DropZone>

        {/* Seven days */}
        <div className="grid grid-cols-1 gap-2 md:grid-flow-col md:auto-cols-[minmax(9rem,1fr)] md:overflow-x-auto md:pb-2">
          {days.map((day, i) => {
            const dayEvents = events.filter((e) => e.startDate <= day && e.endDate >= day);
            const dayItems = items.filter((item) => item.date === day);
            const dayHabits = orderedHabits.filter((h) => !h.endDate || h.endDate >= day);
            return (
              <DropZone
                key={day}
                date={day}
                items={items}
                onDrop={move}
                className={clsx(
                  "brut-border flex min-h-40 min-w-0 flex-col gap-1.5 rounded-lg p-2 md:min-h-[22rem]",
                  day === today ? "brut-shadow-sm bg-yellow/25" : "bg-surface",
                  day < today && "opacity-75"
                )}
              >
                <p className="flex items-baseline justify-between">
                  <span className="font-display text-sm font-bold">
                    {WEEKDAYS[i]} {Number(day.slice(8))}
                  </span>
                  {day === today ? <span className="text-[10px] font-bold uppercase tracking-wide">Today</span> : null}
                </p>
                {dayEvents.map((event) => (
                  <p
                    key={event.id}
                    className="group/ev brut-border flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold"
                    style={{ background: areaOf(event.area).color }}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      📌 {event.title}
                      {event.startDate < day ? " (cont.)" : ""}
                    </span>
                    <button
                      type="button"
                      aria-label={`Delete ${event.title}`}
                      className="opacity-0 group-hover/ev:opacity-100 focus:opacity-100"
                      onClick={() => {
                        if (confirm(`Delete “${event.title}”?`)) startTransition(() => deleteYearPlan(event.id));
                      }}
                    >
                      ✕
                    </button>
                  </p>
                ))}
                {dayItems.map((item) => (
                  <ItemRow key={item.key} item={item} days={days} onMove={move} onDone={setDone} onDelete={remove} />
                ))}
                {dayHabits.length > 0 ? (
                  <div className="mt-auto flex flex-wrap gap-1 border-t-2 border-ink/10 pt-1.5">
                    {dayHabits.map((h) => {
                      const on = logs.has(`${h.id}:${day}`);
                      const area = areaOfHabit(h);
                      return (
                        <button
                          key={h.id}
                          type="button"
                          title={`${h.title}${on ? " ✓" : ""}`}
                          aria-label={`${h.title}, ${WEEKDAYS[i]} ${Number(day.slice(8))}`}
                          aria-pressed={on}
                          disabled={day > today}
                          onClick={() => tick(h.id, day, !on)}
                          className={clsx(
                            "flex h-7 w-7 items-center justify-center rounded-md border-2 border-ink text-[10px] font-bold disabled:opacity-30",
                            on ? "bg-green text-white" : "bg-background text-muted"
                          )}
                          style={area ? { borderColor: areaOf(area).color, borderWidth: 3 } : undefined}
                        >
                          {on ? "✓" : initials(h.title)}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </DropZone>
            );
          })}
        </div>
      </div>

      {orderedHabits.length > 0 ? (
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-muted">
          {orderedHabits.map((h) => (
            <span key={h.id} className="inline-flex items-center gap-1">
              <span className="rounded border-2 border-ink px-1 text-[10px] font-bold text-ink" style={areaOfHabit(h) ? { borderColor: areaOf(areaOfHabit(h)!).color } : undefined}>
                {initials(h.title)}
              </span>
              {h.title}
              {goalHabitIds.has(h.id) ? " ★" : ""}
            </span>
          ))}
          <span>Habit ticks sit at the bottom of each day; days ahead unlock on the day.</span>
        </p>
      ) : null}

      {off.length > 0 ? (
        <p className="mt-3 text-xs font-semibold text-muted">
          Moved to another week: {off.map((i) => `${i.title} (${formatDateShort(i.date!)})`).join(", ")}
        </p>
      ) : null}
    </div>
  );
}

function FocusField({ start, initial }: { start: string; initial: string }) {
  const saved = useRef(initial);
  const [state, setState] = useState<string | null>(null);
  const save = async (text: string) => {
    if (text.trim() === saved.current.trim()) return;
    setState("Saving…");
    const result = await setWeekFocus(start, text);
    if (result.ok) saved.current = text;
    setState(result.ok ? "Saved" : result.error);
  };
  return (
    <label className="block w-full max-w-xl flex-1 sm:min-w-72">
      <span className="mb-1 flex justify-between text-[11px] font-bold uppercase tracking-wide text-muted">
        Week focus · shows on the year board
        {state ? <span>{state}</span> : null}
      </span>
      <input
        key={start}
        defaultValue={initial}
        maxLength={200}
        placeholder="What is this week about?"
        onBlur={(event) => save(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        className="brut-border w-full rounded-md bg-surface px-3 py-2 text-sm font-bold placeholder:font-semibold placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-orange"
      />
    </label>
  );
}

function GoalStrip({ goals, days, today, logs }: { goals: GoalRow[]; days: string[]; today: string; logs: Set<string> }) {
  if (goals.length === 0) {
    return (
      <Link
        href="/year-board"
        className="brut-border brut-press mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-yellow/40 px-4 py-3"
      >
        <span className="text-sm font-bold">No main goal runs this week. Set up to 3 on the year board, each with the habit that drives it.</span>
        <span className="text-xs font-bold uppercase tracking-wide">Year board →</span>
      </Link>
    );
  }
  return (
    <div className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-3">
      {goals.map((goal) => {
        const notYet = goal.startDate !== null && goal.startDate > days[6];
        return (
          <article
            key={goal.id}
            className={clsx("brut-border rounded-lg bg-surface px-3 py-2", notYet && "opacity-60")}
            style={{ borderLeft: `10px solid ${areaOf(goal.area).color}` }}
          >
            <p className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate font-display text-base font-bold">{goal.title}</span>
              <span className="shrink-0 text-[10px] font-bold uppercase text-muted">
                {goal.startDate && goal.startDate > days[0] ? `from ${formatDateShort(goal.startDate)}` : goal.endDate ? `to ${formatDateShort(goal.endDate)}` : ""}
              </span>
            </p>
            {goal.habits.length === 0 ? (
              <p className="text-xs font-semibold text-muted">No habit yet: add one on the year board.</p>
            ) : (
              goal.habits.map((h) => {
                const done = days.filter((d) => logs.has(`${h.id}:${d}`));
                const min = h.daysPerWeek;
                const st = min && days[0] <= today ? weekStatus(min, done, days, today) : null;
                return (
                  <div key={h.id} className="mt-1">
                    <p className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className="min-w-0 truncate">{h.title}</span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span className="text-muted">
                          {done.length}/{min ?? 7}
                        </span>
                        {st ? (
                          <span className={clsx("brut-border rounded-full px-1.5 text-[10px] uppercase", STATUS[st].className)}>{STATUS[st].label}</span>
                        ) : null}
                      </span>
                    </p>
                    {min ? (
                      <div className="mt-1 flex gap-1" aria-hidden>
                        {Array.from({ length: min }, (_, i) => (
                          <span key={i} className={clsx("h-2 flex-1 rounded-full border-2 border-ink", i < done.length ? "bg-green" : "bg-background")} />
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </article>
        );
      })}
    </div>
  );
}

function AddBox({ start, today }: { start: string; today: string }) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const preview = text.trim() ? parsePlanLine(text, today, start) : null;
  const submit = () => {
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return;
    startTransition(async () => {
      const added: string[] = [];
      for (const line of lines) {
        const result = await addPlanLine(line, start);
        if (!result.ok) {
          setMessage({ ok: false, text: result.error });
          return;
        }
        added.push(result.added);
      }
      setText("");
      setMessage({ ok: true, text: `Added ${added.join(" · ")}` });
    });
  };
  return (
    <form
      className="brut-border brut-shadow-sm mt-4 rounded-lg bg-surface p-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="flex gap-2">
        <input
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setMessage(null);
          }}
          maxLength={400}
          aria-label="Add anything"
          placeholder="Add anything: call mom tue · #aws practice test wed · goa trip 24-27 dec · renew passport"
          className="brut-border min-w-0 flex-1 rounded-md bg-background px-3 py-2 text-base font-semibold placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-orange sm:text-sm"
        />
        <button type="submit" disabled={isPending || !text.trim()} className="brut-border brut-press rounded-md bg-orange px-4 text-sm font-bold uppercase text-white disabled:opacity-50">
          Add
        </button>
      </div>
      <p className="mt-1.5 flex min-h-5 flex-wrap items-center gap-1.5 text-xs font-bold">
        {message ? (
          <span className={message.ok ? "text-green" : "text-pink"} role={message.ok ? "status" : "alert"}>
            {message.text}
          </span>
        ) : preview ? (
          <>
            <span className="rounded-full border-2 border-ink px-2">{preview.kind === "event" ? "📌 Event" : "☐ Task"}</span>
            <span className="min-w-0 truncate">{preview.title}</span>
            {preview.tag ? <span className="rounded-full border-2 border-ink bg-ink px-2 text-surface">#{preview.tag}</span> : null}
            <span className="rounded-full border-2 border-ink px-2">
              {preview.kind === "event"
                ? `${formatDateShort(preview.start)} – ${formatDateShort(preview.end)}`
                : preview.date
                  ? formatDateShort(preview.date)
                  : "→ Unplanned"}
            </span>
          </>
        ) : (
          <span className="font-semibold text-muted">
            A day word puts it on that day (tue, 12 dec, tomorrow); none puts it in Unplanned. <code>#goal</code> or <code>#project</code> files it; <code>24-27 dec</code> makes an event.
          </span>
        )}
      </p>
    </form>
  );
}

function DropZone({
  date,
  items,
  onDrop,
  className,
  children,
}: {
  date: string | null;
  items: PlanItem[];
  onDrop: (item: PlanItem, date: string | null) => void;
  className: string;
  children: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={clsx(className, over && "ring-4 ring-orange/60")}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("text/plan-item")) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const item = items.find((i) => i.key === event.dataTransfer.getData("text/plan-item"));
        if (item) onDrop(item, date);
      }}
    >
      {children}
    </div>
  );
}

function ItemRow({
  item,
  days,
  onMove,
  onDone,
  onDelete,
}: {
  item: PlanItem;
  days: string[];
  onMove: (item: PlanItem, date: string | null) => void;
  onDone: (item: PlanItem, done: boolean) => void;
  onDelete: (item: PlanItem) => void;
}) {
  return (
    <div
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plan-item", item.key);
        event.dataTransfer.effectAllowed = "move";
      }}
      className="group/item flex cursor-grab items-start gap-1.5 rounded-md bg-background px-1.5 py-1 active:cursor-grabbing"
      style={{ borderLeft: `5px solid ${item.area ? areaOf(item.area).color : "rgba(22,19,15,.2)"}` }}
    >
      <input
        type="checkbox"
        checked={item.done}
        onChange={(event) => onDone(item, event.target.checked)}
        aria-label={`Done: ${item.title}`}
        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--green)]"
      />
      <span className="min-w-0 flex-1">
        {item.label ? (
          <span className="block truncate text-[9px] font-bold uppercase tracking-wide text-muted">
            {item.href ? <Link href={item.href} className="hover:underline">{item.label}</Link> : item.label}
          </span>
        ) : null}
        <span className={clsx("block text-xs font-semibold [overflow-wrap:anywhere]", item.done && "text-muted line-through")}>{item.title}</span>
      </span>
      {/* Moving without dragging (phones, keyboards) */}
      <span className="relative flex h-4 w-4 shrink-0 items-center justify-center text-xs font-bold text-muted opacity-60 hover:opacity-100 focus-within:opacity-100 md:opacity-0 md:group-hover/item:opacity-100">
      <span aria-hidden>⇄</span>
      <select
        value={item.date ?? ""}
        onChange={(event) => onMove(item, event.target.value || null)}
        aria-label={`Move ${item.title}`}
        title="Move to…"
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        <option value="" disabled={item.date === null}>
          Unplanned
        </option>
        {days.map((d, i) => (
          <option key={d} value={d}>
            {WEEKDAYS[i]} {Number(d.slice(8))}
          </option>
        ))}
        {item.date && !days.includes(item.date) ? <option value={item.date}>{formatDateShort(item.date)}</option> : null}
      </select>
      </span>
      {item.kind === "task" ? (
        <button
          type="button"
          aria-label={`Delete ${item.title}`}
          onClick={() => onDelete(item)}
          className="shrink-0 text-xs text-muted opacity-60 hover:text-pink hover:opacity-100 focus:opacity-100 md:opacity-0 md:group-hover/item:opacity-100"
        >
          ✕
        </button>
      ) : null}
    </div>
  );
}
