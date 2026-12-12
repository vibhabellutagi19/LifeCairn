/** Whole units, or with cents (`cents`) when the figure has them, e.g. one €12.50 entry. */
function digits(n: number, cents: boolean) {
  return cents && !Number.isInteger(Math.round(n * 100) / 100)
    ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
    : { maximumFractionDigits: 0 };
}

export function formatINR(value: number | string, cents = false) {
  const n = typeof value === "string" ? Number(value) : value;
  if (Number.isNaN(n)) return "₹0";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", ...digits(n, cents) }).format(n);
}

export function formatEUR(value: number | string, cents = false) {
  const n = typeof value === "string" ? Number(value) : value;
  if (Number.isNaN(n)) return "€0";
  return new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", ...digits(n, cents) }).format(n);
}

export function formatDateLong(dateStr: string) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function formatDateShort(dateStr: string) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

export const CURRENCIES = ["INR", "EUR"] as const;
export type Currency = (typeof CURRENCIES)[number];

export function isCurrency(value: unknown): value is Currency {
  return CURRENCIES.includes(value as Currency);
}

export function formatMoney(value: number | string, currency: string, cents = false) {
  return currency === "EUR" ? formatEUR(value, cents) : formatINR(value, cents);
}

/** "₹1.2L" / "€1.2K" for tight spots like chart labels on a phone. */
export function formatMoneyCompact(value: number, currency: string) {
  return new Intl.NumberFormat(currency === "EUR" ? "en-IE" : "en-IN", {
    style: "currency",
    currency: currency === "EUR" ? "EUR" : "INR",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function currencySymbol(currency: string) {
  return currency === "EUR" ? "€" : "₹";
}

/**
 * The currency the user sees money in and types it in by default (the ₹/€
 * switch). Finance stores INR, so figures are converted when they are loaded:
 * EUR is only ever chosen together with a saved rate (see src/lib/moneyView.ts).
 */
export type MoneyView = { currency: Currency; eurToInr: number | null };

export const INR_VIEW: MoneyView = { currency: "INR", eurToInr: null };

/** A stored INR figure (a budget, a target, someone's shared total) in the shown currency. */
export function fromINR(inr: number | string, view: MoneyView) {
  const n = Number(inr) || 0;
  return view.currency === "EUR" && view.eurToInr ? n / view.eurToInr : n;
}

/** A shown-currency figure typed by the user, as INR for storing. */
export function toINR(shown: number, view: MoneyView) {
  return view.currency === "EUR" && view.eurToInr ? shown * view.eurToInr : shown;
}

/**
 * A finance entry's amount in the shown currency. A euro entry keeps its own
 * euro figure (a €3,000 salary stays €3,000 when the rate moves); an INR entry
 * is converted at today's rate.
 */
export function entryShown(
  entry: { amount: number | string; currency?: string | null; originalAmount?: number | string | null },
  view: MoneyView
) {
  if (view.currency === "EUR" && entry.currency === "EUR" && entry.originalAmount != null) {
    return Number(entry.originalAmount) || 0;
  }
  return fromINR(entry.amount, view);
}

/** A regular (finance_recurring, kept in its own currency) in the shown currency. */
export function regularShown(item: { amount: number | string; currency: string }, view: MoneyView) {
  const n = Number(item.amount) || 0;
  if (item.currency === view.currency) return n;
  if (!view.eurToInr) return n;
  return item.currency === "EUR" ? n * view.eurToInr : n / view.eurToInr;
}

export type CurrencyTotals = Record<Currency, number>;

// Savings can be in different currencies; totals are kept apart rather than converted.
export function sumByCurrency<T>(
  rows: T[],
  amount: (row: T) => number | string,
  currency: (row: T) => string
): CurrencyTotals {
  const totals: CurrencyTotals = { INR: 0, EUR: 0 };
  for (const row of rows) {
    const key: Currency = currency(row) === "EUR" ? "EUR" : "INR";
    totals[key] += Number(amount(row)) || 0;
  }
  return totals;
}

// "₹1,20,000 · €3,500"; currencies with nothing in them are left out (₹0 if all are empty).
export function formatCurrencyTotals(totals: CurrencyTotals) {
  const parts = CURRENCIES.filter((c) => totals[c] !== 0).map((c) => formatMoney(totals[c], c));
  return parts.length > 0 ? parts.join(" · ") : formatINR(0);
}
