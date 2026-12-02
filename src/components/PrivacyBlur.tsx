"use client";

import { useSyncExternalStore } from "react";
import { clsx } from "clsx";

const CHANGE_EVENT = "lifecairn:privacy-blur";

function readHidden(key: string) {
  try {
    return localStorage.getItem(key) === "hidden";
  } catch {
    return false; // storage unavailable (private mode): stay visible
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** The one setting used by every finance amount that can be hidden. */
export const FINANCE_PRIVACY_KEY = "lifecairn:finance:networth-hidden";

const BLUR =
  "[&_.private-value]:pointer-events-none [&_.private-value]:select-none [&_.private-value]:blur-md";

function usePrivacyHidden(storageKey: string) {
  return useSyncExternalStore(subscribe, () => readHidden(storageKey), () => false);
}

function setHidden(storageKey: string, hidden: boolean) {
  try {
    localStorage.setItem(storageKey, hidden ? "hidden" : "shown");
  } catch {
    return;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Blurs `.private-value` elements inside it when the setting says hidden. No header. */
export function PrivacyScope({
  storageKey = FINANCE_PRIVACY_KEY,
  className,
  children,
}: {
  storageKey?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const hidden = usePrivacyHidden(storageKey);
  return <div className={clsx(className, hidden && BLUR)}>{children}</div>;
}

/** The eye button that hides or shows them. The choice is remembered per browser. */
export function PrivacyToggle({ storageKey = FINANCE_PRIVACY_KEY, label }: { storageKey?: string; label: string }) {
  const hidden = usePrivacyHidden(storageKey);
  return (
    <button
      type="button"
      onClick={() => setHidden(storageKey, !hidden)}
      aria-pressed={hidden}
      aria-label={hidden ? `Show ${label}` : `Hide ${label}`}
      title={hidden ? `Show ${label}` : `Hide ${label}`}
      className="brut-border flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-surface hover:bg-yellow"
    >
      {hidden ? <EyeOffIcon /> : <EyeIcon />}
    </button>
  );
}

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
      <path d="M2 12s3.5-7 10-7c2 0 3.8.7 5.2 1.6M22 12s-3.5 7-10 7c-2 0-3.8-.7-5.2-1.6" strokeLinejoin="round" />
      <path d="M3 3l18 18" strokeLinecap="round" />
    </svg>
  );
}
