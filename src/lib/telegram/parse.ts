import { EXPENSE_CATEGORIES, guessCategory, parseTags, type ExpenseCategory } from "@/lib/financeCategories";
import { todayISO } from "@/lib/dates";

export type ParsedEntry = {
  amount: number;
  /** EUR for "€12 Lidl", INR for "₹250 Swiggy"; a plain number is in the user's shown currency. */
  currency: "INR" | "EUR";
  source: string;
  category: ExpenseCategory | null;
  /** True when the category came from a hint word rather than being typed. */
  guessed: boolean;
  tags: string[];
  /** yyyy-MM-dd. Today unless the message names a date. */
  date: string;
};

export type ParseResult = { ok: true; entry: ParsedEntry } | { ok: false; error: string };

/* ------------------------------------------------------------------ */
/* Dates. All arithmetic is on UTC midnights of yyyy-MM-dd strings.    */
/* ------------------------------------------------------------------ */

const DAY_MS = 86_400_000;

function toUTC(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** yyyy-MM-dd for a real calendar date, else null (rejects 31/02 etc.). */
function isoIfValid(y: number, m: number, d: number) {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const iso = fromUTC(Date.UTC(y, m - 1, d));
  return iso === `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` ? iso : null;
}

// "sun" alone is left out on purpose: it is too often part of a description.
const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};

/**
 * A date word, or null if the token isn't one:
 * today · yesterday/yday · 3d (days ago) · mon…sunday (most recent, today
 * included) · 3/11 (day/month; last year if that date is still ahead) ·
 * 3/11/2026 or 3/11/26 · 2026-11-03.
 */
export function parseDateToken(token: string, today: string): string | null {
  const t = token.toLowerCase();
  const now = toUTC(today);
  if (t === "today") return today;
  if (t === "yesterday" || t === "yday") return fromUTC(now - DAY_MS);

  const daysAgo = t.match(/^(\d{1,3})d$/);
  if (daysAgo) {
    const n = Number(daysAgo[1]);
    return n <= 366 ? fromUTC(now - n * DAY_MS) : null;
  }

  if (t in WEEKDAYS) {
    const back = (new Date(now).getUTCDay() - WEEKDAYS[t] + 7) % 7;
    return fromUTC(now - back * DAY_MS);
  }

  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return isoIfValid(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const dmy = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    if (dmy[3]) {
      const y = Number(dmy[3]);
      return isoIfValid(y < 100 ? 2000 + y : y, m, d);
    }
    const thisYear = Number(today.slice(0, 4));
    const candidate = isoIfValid(thisYear, m, d);
    if (!candidate) return null;
    // No year given and the date is still ahead: it means last year.
    return candidate > today ? isoIfValid(thisYear - 1, m, d) : candidate;
  }
  return null;
}

function parseAmount(token: string): number | null {
  const cleaned = token.replace(/^[€₹$]|[€₹$]$/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return n > 0 && n < 10_000_000 ? n : null;
}

function asCategory(word: string): ExpenseCategory | null {
  const lower = word.toLowerCase();
  return EXPENSE_CATEGORIES.find((c) => c.toLowerCase() === lower) ?? null;
}

/**
 * "12.50 Lidl food #goa-trip yesterday" → amount 12.5, source "Lidl",
 * (written "€12.50" it is a euro amount, "₹250" rupees, a plain number is in
 * `plainCurrency`, the user's shown currency),
 * category Food, tags [goa-trip], date yesterday. The amount may come first or
 * last; an exact category name is taken out of the description.
 */
export function parseEntry(
  text: string,
  kind: "expense" | "income",
  today: string = todayISO(),
  plainCurrency: "INR" | "EUR" = "INR"
): ParseResult {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const amountIndex = tokens.findIndex((t) => parseAmount(t) !== null);
  if (amountIndex === -1) {
    return { ok: false, error: "I couldn't find an amount." };
  }
  const amount = parseAmount(tokens[amountIndex])!;
  const written = tokens[amountIndex];
  const currency = written.includes("€") ? "EUR" : written.includes("₹") ? "INR" : plainCurrency;
  let words = tokens.filter((_, i) => i !== amountIndex);

  const tags = kind === "expense" ? parseTags(words.filter((w) => w.startsWith("#")).map((w) => w.slice(1)).join(",")) : [];
  words = words.filter((w) => !w.startsWith("#"));

  // A date word anywhere in the message (the last one wins) is taken out of the description.
  let date = today;
  words = words.filter((w) => {
    const parsed = parseDateToken(w, today);
    if (parsed === null) return true;
    date = parsed;
    return false;
  });

  let category: ExpenseCategory | null = null;
  let guessed = false;
  if (kind === "expense") {
    // An explicit category name (last one wins) is removed from the description,
    // unless it is the only word, in which case it is both.
    for (let i = words.length - 1; i >= 0; i--) {
      const match = asCategory(words[i]);
      if (match) {
        category = match;
        if (words.length > 1) words = words.filter((_, j) => j !== i);
        break;
      }
    }
    if (!category) {
      const hint = guessCategory(words.join(" "));
      if (hint) {
        category = hint;
        guessed = true;
      }
    }
  }

  const source = words.join(" ").slice(0, 200);
  if (!source) {
    return { ok: false, error: kind === "expense" ? "What was it for?" : "Where did it come from?" };
  }
  return { ok: true, entry: { amount, currency, source, category, guessed, tags, date } };
}

/* ------------------------------------------------------------------ */
/* Tasks: "/add call bank fri #german". Dates look forward.             */
/* ------------------------------------------------------------------ */

const MONTH_NAMES: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

/** The next date with this month and day, today included; next year if it has passed. */
function upcoming(today: string, m: number, d: number) {
  const year = Number(today.slice(0, 4));
  const candidate = isoIfValid(year, m, d);
  if (!candidate) return null;
  return candidate >= today ? candidate : isoIfValid(year + 1, m, d);
}

/** A forward-looking date word: today · tomorrow/tmr · mon…sunday (the next one) · 12/12 · 2026-12-12. */
function futureDateToken(token: string, today: string): string | null {
  const t = token.toLowerCase().replace(/[.,]$/, "");
  const now = toUTC(today);
  if (t === "today" || t === "tod") return today;
  if (t === "tomorrow" || t === "tmr" || t === "tmrw" || t === "tom") return fromUTC(now + DAY_MS);
  if (t in WEEKDAYS) {
    const ahead = (WEEKDAYS[t] - new Date(now).getUTCDay() + 7) % 7 || 7;
    return fromUTC(now + ahead * DAY_MS);
  }
  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return isoIfValid(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const dm = t.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (dm) return upcoming(today, Number(dm[2]), Number(dm[1]));
  return null;
}

export type ParsedTask = { title: string; date: string; goalTag: string | null; dateGiven: boolean };

/**
 * A task typed in Telegram. Date words anywhere override the default day
 * ("dec 12" and "12 dec" too); one #word names the goal it serves.
 */
export function parseTask(text: string, today: string, defaultDate: string): ParsedTask | null {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  let date: string | null = null;
  let goalTag: string | null = null;
  const kept: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const next = tokens[i + 1]?.toLowerCase().replace(/[.,]$/, "");
    const lower = token.toLowerCase().replace(/[.,]$/, "");
    if (!date && lower in MONTH_NAMES && next && /^\d{1,2}$/.test(next)) {
      date = upcoming(today, MONTH_NAMES[lower], Number(next));
      if (date) { i++; continue; }
    }
    if (!date && /^\d{1,2}$/.test(lower) && next && next in MONTH_NAMES) {
      date = upcoming(today, MONTH_NAMES[next], Number(lower));
      if (date) { i++; continue; }
    }
    const asDate: string | null = date ? null : futureDateToken(token, today);
    if (asDate) { date = asDate; continue; }
    if (!goalTag && /^#[\p{L}\p{N}_-]{2,}$/u.test(token)) { goalTag = token.slice(1).toLowerCase(); continue; }
    kept.push(token);
  }
  const title = kept.join(" ").trim().slice(0, 300);
  if (!title) return null;
  return { title, date: date ?? defaultDate, goalTag, dateGiven: date !== null };
}

/* ------------------------------------------------------------------ */
/* The planner's one box: a task, or an event over a run of days.      */
/* ------------------------------------------------------------------ */

export type ParsedPlanLine =
  | { kind: "task"; title: string; date: string | null; tag: string | null }
  | { kind: "event"; title: string; start: string; end: string; tag: string | null };

const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*";
const RANGES: { re: RegExp; pick: (m: RegExpMatchArray) => [number, number, number, number] }[] = [
  // 30 dec - 2 jan
  { re: new RegExp(`\\b(\\d{1,2})\\s+${MONTH}\\s*(?:-|–|to)\\s*(\\d{1,2})\\s+${MONTH}\\b`, "i"), pick: (m) => [Number(m[1]), MONTH_NAMES[m[2].toLowerCase()], Number(m[3]), MONTH_NAMES[m[4].toLowerCase()]] },
  // 24-27 dec
  { re: new RegExp(`\\b(\\d{1,2})\\s*(?:-|–|to)\\s*(\\d{1,2})\\s+${MONTH}\\b`, "i"), pick: (m) => [Number(m[1]), MONTH_NAMES[m[3].toLowerCase()], Number(m[2]), MONTH_NAMES[m[3].toLowerCase()]] },
  // dec 24-27
  { re: new RegExp(`\\b${MONTH}\\s+(\\d{1,2})\\s*(?:-|–|to)\\s*(\\d{1,2})\\b`, "i"), pick: (m) => [Number(m[2]), MONTH_NAMES[m[1].toLowerCase()], Number(m[3]), MONTH_NAMES[m[1].toLowerCase()]] },
];

/**
 * One line from the planner's box. "goa trip 24-27 dec" is an event; anything
 * else is a task, on the day a date word names or unplanned (null) without one.
 * With `weekStart`, a weekday means that day of the week being planned.
 */
export function parsePlanLine(text: string, today: string, weekStart?: string): ParsedPlanLine | null {
  let line = text.trim();
  for (const { re, pick } of RANGES) {
    const m = line.match(re);
    if (!m) continue;
    const [d1, m1, d2, m2] = pick(m);
    const start = upcoming(today, m1, d1);
    if (!start) break;
    let end = isoIfValid(Number(start.slice(0, 4)), m2, d2);
    if (end && end < start) end = isoIfValid(Number(start.slice(0, 4)) + 1, m2, d2);
    if (!end) break;
    line = `${line.slice(0, m.index)} ${line.slice((m.index ?? 0) + m[0].length)}`;
    const rest = parseTask(line, today, start);
    if (!rest) return null;
    return { kind: "event", title: rest.title, start, end, tag: rest.goalTag };
  }
  if (weekStart) {
    line = line
      .split(/\s+/)
      .map((token) => {
        const t = token.toLowerCase().replace(/[.,]$/, "");
        return t in WEEKDAYS ? fromUTC(toUTC(weekStart) + ((WEEKDAYS[t] + 6) % 7) * DAY_MS) : token;
      })
      .join(" ");
  }
  const task = parseTask(line, today, "");
  if (!task) return null;
  return { kind: "task", title: task.title, date: task.dateGiven ? task.date : null, tag: task.goalTag };
}
