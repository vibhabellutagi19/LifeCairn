// The top and bottom of the Wealth page: the headline figures with the month's
// snapshot status, and the calendar of saved snapshots. No hooks.

import Link from "next/link";
import { clsx } from "clsx";
import { Card } from "@/components/ui";
import { CardHeader } from "@/components/FinanceHeadings";
import { PrivacyToggle } from "@/components/PrivacyBlur";
import { financeHref, formatMonthLabel, formatSignedTotals } from "@/lib/financeView";
import { CURRENCIES, formatDateShort, formatMoney, type Currency, type CurrencyTotals } from "@/lib/format";

const label = "text-[11px] font-bold uppercase tracking-wide";

export function WealthSummary({
  totals,
  eurToInr,
  shown,
  rateEditor,
  change,
  returns,
  monthLabel,
  savedOn,
}: {
  /** What every saving is worth now. */
  totals: CurrencyTotals;
  /** ₹ per €, when set: shows INR and EUR as one total. */
  eurToInr: number | null;
  /** The ₹/€ switch: the combined total is in this currency. */
  shown: Currency;
  rateEditor?: React.ReactNode;
  /** Difference between the last two snapshots. */
  change: { totals: CurrencyTotals; from: string; to: string } | null;
  /** Investments in the latest snapshot up to the selected month. */
  returns: { invested: CurrencyTotals; present: CurrencyTotals; date: string } | null;
  monthLabel: string;
  /** Date of the selected month's snapshot, when there is one. */
  savedOn: string | null;
}) {
  const held = CURRENCIES.filter((c) => totals[c] !== 0);
  // One combined figure in the shown currency, when the rate allows it and it adds anything
  // (savings held in more than one currency, or only in the other one).
  const combined =
    eurToInr && held.some((c) => c !== shown)
      ? shown === "EUR"
        ? totals.EUR + totals.INR / eurToInr
        : totals.INR + totals.EUR * eurToInr
      : null;
  const headline =
    combined !== null
      ? [formatMoney(combined, shown)]
      : held.length > 0
        ? held.map((c) => formatMoney(totals[c], c))
        : [formatMoney(0, "INR")];
  const returnRows = returns ? CURRENCIES.filter((c) => returns.invested[c] !== 0 || returns.present[c] !== 0) : [];

  return (
    <section aria-label="Net worth and returns" className="brut-border brut-shadow overflow-hidden rounded-lg bg-surface">
      <div className="grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex flex-col bg-ink p-4 text-surface sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <h2 className={`${label} opacity-80`}>Net worth</h2>
            <span className="text-ink">
              <PrivacyToggle label="amounts" />
            </span>
          </div>
          {headline.map((value) => (
            <p key={value} className="private-value font-display text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
              {value}
            </p>
          ))}
          {combined !== null ? (
            <p className="private-value mt-1 text-sm font-semibold opacity-80">
              {held.map((c) => formatMoney(totals[c], c)).join(" + ")}
            </p>
          ) : null}
          {change ? (
            <p className="mt-4 text-sm font-semibold">
              <span className="private-value font-bold text-yellow">{formatSignedTotals(change.totals)}</span>{" "}
              <span className="opacity-80">
                from {formatDateShort(change.from)} to {formatDateShort(change.to)}
              </span>
            </p>
          ) : null}
        </div>

        <div className="flex flex-col p-4 sm:p-6">
          <h2 className="font-display text-lg font-bold leading-tight">Investment returns</h2>
          <p className="text-sm font-semibold text-muted">
            {returns ? `As of ${formatDateShort(returns.date)} ${returns.date.slice(0, 4)}, without emergency funds.` : "No snapshot up to this month yet."}
          </p>
          {returns && returnRows.length > 0 ? (
            <div className="mt-4 divide-y-2 divide-ink/10">
              {returnRows.map((c) => {
                const gain = returns.present[c] - returns.invested[c];
                const rate = returns.invested[c] > 0 ? (gain / returns.invested[c]) * 100 : null;
                return (
                  <dl key={c} className="grid grid-cols-2 gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-3">
                    <div>
                      <dt className={`${label} text-muted`}>Put in</dt>
                      <dd className="private-value font-display text-lg font-bold sm:text-xl">{formatMoney(returns.invested[c], c)}</dd>
                    </div>
                    <div>
                      <dt className={`${label} text-muted`}>Worth</dt>
                      <dd className="private-value font-display text-lg font-bold sm:text-xl">{formatMoney(returns.present[c], c)}</dd>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <dt className={`${label} text-muted`}>{gain >= 0 ? "Gain" : "Loss"}</dt>
                      <dd className={clsx("font-display text-lg font-bold sm:text-xl", gain >= 0 ? "text-green" : "text-pink")}>
                        <span className="private-value">
                          {gain > 0 ? "+" : ""}
                          {formatMoney(gain, c)}
                        </span>
                        {rate !== null ? <span className="ml-2 text-sm">{`${rate > 0 ? "+" : ""}${rate.toFixed(1)}%`}</span> : null}
                      </dd>
                    </div>
                  </dl>
                );
              })}
            </div>
          ) : null}
          {rateEditor ? <div className="mt-auto pt-4">{rateEditor}</div> : null}
        </div>
      </div>

      <div
        className={clsx(
          "flex flex-wrap items-center justify-between gap-3 border-t-[3px] border-ink px-4 py-3 sm:px-6",
          savedOn ? "bg-background" : "bg-yellow"
        )}
      >
        <p className="text-sm font-bold">
          {savedOn ? `${monthLabel} is saved, as of ${formatDateShort(savedOn)}.` : `${monthLabel} isn’t saved yet.`}
        </p>
        <a
          href="#snapshot"
          className={clsx(
            "brut-border brut-shadow-sm brut-press inline-flex min-h-11 items-center rounded-md px-4 py-2 text-sm font-bold uppercase tracking-wide sm:min-h-0",
            savedOn ? "bg-surface hover:bg-yellow" : "bg-green text-white"
          )}
        >
          {savedOn ? "Edit values" : "Update values"}
        </a>
      </div>
    </section>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Every year with snapshots as twelve months: filled = saved, empty = missing. */
export function SnapshotCalendar({
  saved,
  selectedMonth,
  currentMonth,
  importer,
}: {
  saved: string[];
  selectedMonth: string;
  currentMonth: string;
  /** The "Import history" button. */
  importer: React.ReactNode;
}) {
  const months = new Set(saved);
  const thisYear = Number(currentMonth.slice(0, 4));
  const firstYear = Math.min(thisYear, ...saved.map((m) => Number(m.slice(0, 4))));
  const lastYear = Math.max(thisYear, ...saved.map((m) => Number(m.slice(0, 4))));
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => lastYear - i);

  return (
    <Card>
      <CardHeader
        title="Past snapshots"
        description="Green months are saved. Pick any month to see it or fill it in."
        action={
          <>
            {saved.length > 0 ? (
              <a href="/finance/export/snapshots" className="px-2 text-xs font-bold uppercase tracking-wide text-blue hover:underline">
                Download CSV
              </a>
            ) : null}
            {importer}
          </>
        }
      />
      <div className="space-y-3">
        {years.map((year) => (
          <div key={year} className="sm:flex sm:items-center sm:gap-3">
            <p className="mb-1 w-12 shrink-0 font-display font-bold sm:mb-0">{year}</p>
            <ul className="grid flex-1 grid-cols-6 gap-1.5 sm:grid-cols-12">
              {MONTHS.map((name, i) => {
                const month = `${year}-${String(i + 1).padStart(2, "0")}`;
                const isSaved = months.has(month);
                const cell = "flex min-h-10 items-center justify-center rounded-md border-2 text-xs font-bold";
                if (month > currentMonth && !isSaved) {
                  return (
                    <li key={month} aria-hidden className={`${cell} border-transparent text-muted/50`}>
                      {name}
                    </li>
                  );
                }
                return (
                  <li key={month}>
                    <Link
                      href={financeHref(month, "/finance/wealth")}
                      aria-label={`${formatMonthLabel(month)}, ${isSaved ? "saved" : "not saved"}`}
                      aria-current={month === selectedMonth ? "page" : undefined}
                      className={clsx(
                        cell,
                        isSaved ? "border-ink bg-green text-white" : "border-dashed border-ink/40 bg-surface hover:bg-yellow",
                        month === selectedMonth && "ring-2 ring-orange ring-offset-2 ring-offset-surface"
                      )}
                    >
                      {name}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </Card>
  );
}
