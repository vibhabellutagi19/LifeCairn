"use client";

import { useState, useTransition } from "react";
import { clsx } from "clsx";
import { Button, Input } from "@/components/ui";
import { setDisplayCurrency, setEurToInr } from "@/lib/actions/finance";
import type { Currency } from "@/lib/format";

/**
 * ₹ | €: the currency money is shown in on every page, and the one entry
 * forms start in. Without a saved rate, picking € asks for it first.
 */
export function CurrencySwitch({ currency, hasRate }: { currency: Currency; hasRate: boolean }) {
  const [isPending, startTransition] = useTransition();
  const [askRate, setAskRate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = (next: Currency) => {
    if (next === currency) return;
    if (next === "EUR" && !hasRate) {
      setAskRate(true);
      return;
    }
    startTransition(async () => {
      const result = await setDisplayCurrency(next);
      setError(result.ok ? null : result.error);
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <div
        role="group"
        aria-label="Show and enter money in"
        className="brut-border brut-shadow-sm flex overflow-hidden rounded-md bg-surface"
      >
        {(["INR", "EUR"] as const).map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={currency === c}
            disabled={isPending}
            onClick={() => pick(c)}
            title={c === "INR" ? "Show and enter money in rupees" : "Show and enter money in euros"}
            className={clsx(
              "min-h-9 px-3 font-display text-sm font-bold disabled:opacity-60",
              currency === c ? "bg-ink text-surface" : "hover:bg-yellow"
            )}
          >
            {c === "INR" ? "₹ INR" : "€ EUR"}
          </button>
        ))}
      </div>
      {askRate ? (
        <form
          className="flex flex-wrap items-center justify-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            startTransition(async () => {
              const saved = await setEurToInr(formData);
              if (!saved.ok) return setError(saved.error);
              const result = await setDisplayCurrency("EUR");
              setError(result.ok ? null : result.error);
              if (result.ok) setAskRate(false);
            });
          }}
        >
          <span className="text-xs font-bold">€1 = ₹</span>
          <Input
            name="eurToInr"
            inputMode="decimal"
            placeholder="e.g. 104.5"
            aria-label="Rupees per euro"
            className="w-24 min-w-0 py-1"
            required
            autoFocus
          />
          <Button type="submit" size="sm" variant="green" disabled={isPending}>
            Save
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={isPending} onClick={() => setAskRate(false)}>
            Cancel
          </Button>
        </form>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs font-bold text-pink">
          {error}
        </p>
      ) : null}
    </div>
  );
}
