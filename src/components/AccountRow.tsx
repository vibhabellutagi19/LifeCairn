"use client";

import { useState, useTransition } from "react";
import { Button, Input, Select } from "@/components/ui";
import { deleteSaving, updateContribution, updateSaving } from "@/lib/actions/finance";

const TYPE_LABEL: Record<string, string> = {
  fd: "Fixed Deposit",
  rd: "Recurring Deposit",
  mutual_fund: "Mutual Fund",
  cash: "Emergency Fund",
  bank: "Bank",
  stocks: "Stocks",
  ppf: "PPF",
  other: "Other",
};

// Rename / retype / delete a saving from inside the snapshot form. Uses buttons
// rather than a nested <form>; balances are edited through the snapshot itself.
export function SavingAccountControls({
  id,
  name,
  type,
  balance,
  currency,
  note,
  termsHref,
  hasTerms = false,
  children,
}: {
  id: number;
  name: string;
  type: string;
  balance: string;
  currency: string;
  /** Where the snapshot figures came from. */
  note?: string | null;
  /** FD/RD only: where its rate and dates are edited (the Deposits card). */
  termsHref?: string;
  hasTerms?: boolean;
  /** More controls for the line under the name. */
  children?: React.ReactNode;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [nameValue, setNameValue] = useState(name);
  const [typeValue, setTypeValue] = useState(type);
  const [currencyValue, setCurrencyValue] = useState(currency);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const dirty = nameValue.trim() !== name || typeValue !== type || currencyValue !== currency;

  if (!isEditing) {
    return (
      <div className="min-w-0">
        <p className="flex min-w-0 items-center gap-2">
          <span className="truncate font-bold" title={name}>{name}</span>
          <span className="shrink-0 rounded-full bg-background px-2 py-0.5 text-[11px] font-semibold text-muted">
            {TYPE_LABEL[type] ?? type}
            {currency === "EUR" ? " · €" : ""}
          </span>
        </p>
        {note ? <p className="text-xs font-semibold text-muted">{note}</p> : null}
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-bold text-blue">
          <button
            type="button"
            aria-label={`Edit ${name}`}
            className="py-1 hover:underline"
            onClick={() => {
              setNameValue(name);
              setTypeValue(type);
              setCurrencyValue(currency);
              setIsEditing(true);
            }}
          >
            Edit
          </button>
          {termsHref ? (
            <a href={termsHref} className="py-1 hover:underline">
              {hasTerms ? "Rate and dates" : "+ Add rate and dates"}
            </a>
          ) : null}
          {children}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        aria-label="Saving name"
        value={nameValue}
        onChange={(event) => setNameValue(event.target.value)}
        onKeyDown={(event) => {
          // Enter would otherwise save the whole snapshot.
          if (event.key === "Enter") event.preventDefault();
        }}
        className="basis-full"
      />
      <Select aria-label="Saving type" className="!w-auto min-w-0 flex-1" value={typeValue} onChange={(event) => setTypeValue(event.target.value)}>
        {Object.entries(TYPE_LABEL).map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </Select>
      <Select aria-label="Currency" className="!w-auto" value={currencyValue} onChange={(event) => setCurrencyValue(event.target.value)}>
        <option value="INR">₹ INR</option>
        <option value="EUR">€ EUR</option>
      </Select>
      <Button
        type="button"
        size="sm"
        variant="green"
        disabled={isPending || !dirty || !nameValue.trim()}
        onClick={() => {
          const formData = new FormData();
          formData.set("name", nameValue);
          formData.set("type", typeValue);
          formData.set("balance", balance);
          formData.set("currency", currencyValue);
          startTransition(async () => {
            const result = await updateSaving(id, formData);
            if (!result.ok) {
              setError(result.error);
              return;
            }
            setError(null);
            setIsEditing(false);
          });
        }}
      >
        {isPending ? "Saving..." : "Save"}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={isPending}
        onClick={() => {
          setError(null);
          setIsEditing(false);
        }}
      >
        Cancel
      </Button>
      <button
        type="button"
        aria-label={`Delete ${name}`}
        disabled={isPending}
        className="ml-auto px-2 py-1 text-xs font-bold text-pink hover:underline disabled:opacity-50"
        onClick={() => {
          if (!confirm(`Delete "${name}"? Past snapshots keep their values.`)) return;
          startTransition(() => {
            deleteSaving(id);
          });
        }}
      >
        Delete
      </button>
      {error ? (
        <p role="alert" className="basis-full text-xs font-bold text-pink">
          {error}
        </p>
      ) : null}
    </div>
  );
}

// The monthly investment (SIP, PPF, ...) on a saving. It sits inside the
// snapshot form, so the inputs are unnamed and Enter saves only this.
export function ContributionControls({
  id,
  name,
  label,
  amount,
  start,
}: {
  id: number;
  name: string;
  /** "SIP ₹5,000 monthly", or null when none is set. */
  label: string | null;
  amount: string | null;
  start: string | null;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [amountValue, setAmountValue] = useState(amount ?? "");
  const [startValue, setStartValue] = useState(start ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const save = (nextAmount: string, nextStart: string) => {
    const formData = new FormData();
    formData.set("contributionAmount", nextAmount);
    formData.set("contributionStart", nextStart);
    startTransition(async () => {
      const result = await updateContribution(id, formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setIsEditing(false);
    });
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    save(amountValue, startValue);
  };

  if (!isEditing) {
    return (
      <button
        type="button"
        className="py-1 hover:underline"
        onClick={() => {
          setAmountValue(amount ?? "");
          setStartValue(start ?? "");
          setError(null);
          setIsEditing(true);
        }}
      >
        {label ?? "+ Monthly investment"}
      </button>
    );
  }

  return (
    <div className="w-full space-y-2 text-ink">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={`Monthly amount for ${name}`}
          placeholder="Amount a month"
          inputMode="decimal"
          value={amountValue}
          onChange={(event) => setAmountValue(event.target.value)}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1"
        />
        <Input
          aria-label={`First date for ${name}`}
          type="date"
          value={startValue}
          onChange={(event) => setStartValue(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="green" disabled={isPending} onClick={() => save(amountValue, startValue)}>
          {isPending ? "Saving..." : "Save"}
        </Button>
        {amount ? (
          <Button type="button" size="sm" variant="ghost" disabled={isPending} onClick={() => save("", "")}>
            Stop
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="ghost" disabled={isPending} onClick={() => setIsEditing(false)}>
          Cancel
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-xs font-bold text-pink">
          {error}
        </p>
      ) : null}
    </div>
  );
}
