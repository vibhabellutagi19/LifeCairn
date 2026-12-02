"use client";

import { useState, useTransition } from "react";
import { clsx } from "clsx";
import { Button, Input } from "@/components/ui";
import { ContributionControls, SavingAccountControls } from "@/components/AccountRow";
import { saveMonthlyFinanceSnapshot } from "@/lib/actions/finance";
import { formatSignedTotals } from "@/lib/financeView";
import { formatCurrencyTotals, formatMoney, sumByCurrency } from "@/lib/format";

export type SnapshotFormRow = {
  id: number;
  name: string;
  type: string;
  balance: string;
  currency: string;
  /** Prefilled figures: already saved, calculated, or carried over. */
  invested: string;
  current: string;
  /** Where the prefilled figures came from. */
  note: string | null;
  /** Both figures follow from the deposit's terms, so there's nothing to look up. */
  automatic: boolean;
  termsHref?: string;
  canContribute: boolean;
  contributionAmount: string | null;
  contributionStart: string | null;
};

type Edit = { invested?: string; current?: string };

/** "747840.50" → "7,47,840.50"; the server action strips the commas again. */
function grouped(value: string, currency: string) {
  const n = Number(value);
  return new Intl.NumberFormat(currency === "EUR" ? "en-IE" : "en-IN", {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);
}

function parse(value: string) {
  const text = value.replaceAll(",", "").trim();
  const n = Number(text);
  return text && Number.isFinite(n) && n >= 0 ? n : null;
}

const COLUMNS = "sm:grid-cols-[minmax(0,1fr)_10rem_10rem_7rem]";

/** The month's values for every saving, with the gain worked out while typing. */
export function SnapshotForm({
  month,
  monthLabel,
  date,
  dateRange,
  rows,
}: {
  month: string;
  monthLabel: string;
  date: string;
  dateRange: { start: string; end: string };
  rows: SnapshotFormRow[];
}) {
  // Only what was typed; everything else follows the prefilled figures, so
  // changing a saving's terms or SIP doesn't lose the other edits.
  const [edits, setEdits] = useState<Record<number, Edit>>({});
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const filled = rows.map((row) => {
    const invested = edits[row.id]?.invested ?? grouped(row.invested, row.currency);
    const current = edits[row.id]?.current ?? grouped(row.current, row.currency);
    return { row, invested, current, investedValue: parse(invested), currentValue: parse(current) };
  });
  const groups = [
    { title: "Check these", hint: "Look up what each is worth today.", items: filled.filter((f) => !f.row.automatic) },
    { title: "Worked out for you", hint: "From each deposit’s rate and dates.", items: filled.filter((f) => f.row.automatic) },
  ].filter((group) => group.items.length > 0);

  const worth = sumByCurrency(filled, (f) => f.currentValue ?? 0, (f) => f.row.currency);
  const gain = sumByCurrency(filled, (f) => (f.currentValue ?? 0) - (f.investedValue ?? 0), (f) => f.row.currency);

  const edit = (id: number, change: Edit) => setEdits((all) => ({ ...all, [id]: { ...all[id], ...change } }));

  return (
    <form
      className="mt-5"
      onSubmit={(event) => {
        event.preventDefault();
        const wrong = filled.find((f) => f.investedValue === null || f.currentValue === null);
        if (wrong) {
          setError(`Check the amounts for ${wrong.row.name}.`);
          return;
        }
        setError(null);
        const formData = new FormData(event.currentTarget);
        startTransition(async () => {
          try {
            await saveMonthlyFinanceSnapshot(month, formData);
            setEdits({});
          } catch {
            setError("That didn’t save. Your figures are still here, so try again.");
          }
        });
      }}
    >
      <label className="mb-5 flex flex-wrap items-center gap-2 text-sm font-bold">
        Values as of
        <Input
          key={date}
          type="date"
          name="snapshotDate"
          defaultValue={date}
          min={dateRange.start}
          max={dateRange.end}
          required
          className="!w-auto"
        />
      </label>

      <div className="space-y-6">
        {groups.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <div className={`mb-2 grid items-end gap-3 sm:px-4 ${COLUMNS}`}>
              <div>
                <h4 className="font-display font-bold leading-tight">{group.title}</h4>
                <p className="text-xs font-semibold text-muted">{group.hint}</p>
              </div>
              {["Put in", "Worth now", "Gain"].map((title) => (
                <span
                  key={title}
                  aria-hidden
                  className="hidden text-right text-[11px] font-bold uppercase tracking-wide text-muted sm:block"
                >
                  {title}
                </span>
              ))}
            </div>
            <ul className="brut-border divide-y-2 divide-ink/10 rounded-md">
              {group.items.map(({ row, invested, current, investedValue, currentValue }) => {
                const diff = investedValue !== null && currentValue !== null ? currentValue - investedValue : null;
                const rate = diff !== null && investedValue ? (diff / investedValue) * 100 : null;
                return (
                  <li key={row.id} className={`grid grid-cols-2 gap-x-3 gap-y-2 p-3 sm:items-center sm:px-4 ${COLUMNS}`}>
                    <div className="col-span-2 min-w-0 sm:col-span-1">
                      <SavingAccountControls
                        id={row.id}
                        name={row.name}
                        type={row.type}
                        balance={row.balance}
                        currency={row.currency}
                        note={row.note}
                        termsHref={row.termsHref}
                        hasTerms={row.automatic}
                      >
                        {row.canContribute ? (
                          <ContributionControls
                            id={row.id}
                            name={row.name}
                            label={row.contributionAmount ? `${formatMoney(row.contributionAmount, row.currency)} monthly` : null}
                            amount={row.contributionAmount}
                            start={row.contributionStart}
                          />
                        ) : null}
                      </SavingAccountControls>
                    </div>
                    <label>
                      <span className="mb-1 block text-[11px] font-bold uppercase text-muted sm:sr-only">Put in</span>
                      <Input
                        name={`invested-${row.id}`}
                        value={invested}
                        onChange={(event) => edit(row.id, { invested: event.target.value })}
                        inputMode="decimal"
                        aria-invalid={investedValue === null}
                        className={clsx("text-right tabular-nums", investedValue === null && "!border-pink")}
                        required
                      />
                    </label>
                    <label>
                      <span className="mb-1 block text-[11px] font-bold uppercase text-muted sm:sr-only">Worth now</span>
                      <Input
                        name={`current-${row.id}`}
                        value={current}
                        onChange={(event) => edit(row.id, { current: event.target.value })}
                        inputMode="decimal"
                        aria-invalid={currentValue === null}
                        className={clsx("text-right tabular-nums", currentValue === null && "!border-pink")}
                        required
                      />
                    </label>
                    <p
                      className={clsx(
                        "col-span-2 text-right text-sm font-bold tabular-nums sm:col-span-1",
                        !diff ? "text-muted" : diff > 0 ? "text-green" : "text-pink"
                      )}
                    >
                      {diff === null ? (
                        "–"
                      ) : (
                        <>
                          <span className="private-value sm:block">
                            {diff > 0 ? "+" : ""}
                            {formatMoney(diff, row.currency)}
                          </span>{" "}
                          {rate !== null ? <span className="text-xs">{`${rate > 0 ? "+" : ""}${rate.toFixed(1)}%`}</span> : null}
                        </>
                      )}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <div className="brut-border sticky bottom-2 z-10 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-md bg-background px-3 py-3 sm:px-4">
        <div aria-live="polite" className="min-w-0">
          <p className="private-value font-display font-bold leading-tight sm:text-lg">{formatCurrencyTotals(worth)}</p>
          {error ? (
            <p role="alert" className="text-xs font-bold text-pink">
              {error}
            </p>
          ) : (
            <p className="text-xs font-semibold text-muted">
              Total worth, gain <span className="private-value">{formatSignedTotals(gain)}</span>
            </p>
          )}
        </div>
        <Button type="submit" variant="green" disabled={isPending} className="w-full sm:w-auto">
          {isPending ? "Saving..." : `Save ${monthLabel}`}
        </Button>
      </div>
    </form>
  );
}
