"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import Link from "next/link";
import { Button, Card } from "@/components/ui";

// Shown when any page below the root layout throws, so the sidebar stays put.
export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-xl pt-6 md:pt-16">
      <Card className="border-t-[8px] border-t-pink">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-pink">Something broke</p>
        <h1 className="mt-1 font-display text-3xl font-bold">This page tripped over itself.</h1>
        <p className="mt-2 text-sm font-semibold text-muted">
          Your data is safe. Try again, or head back to the dashboard.
        </p>
        {error.digest ? (
          <p className="mt-3 text-xs font-semibold text-muted">
            Reference: <code>{error.digest}</code>
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-2">
          <Button type="button" variant="primary" onClick={() => retry()}>
            Try again
          </Button>
          <Link
            href="/"
            className="brut-border brut-shadow-sm brut-press inline-flex min-h-11 items-center justify-center rounded-md bg-surface px-4 py-2 text-sm font-bold uppercase tracking-wide hover:bg-yellow sm:min-h-0"
          >
            Dashboard
          </Link>
        </div>
      </Card>
    </div>
  );
}
