// Shown while a page's server queries run, so navigation responds straight away.
export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="mx-auto max-w-[1500px] animate-pulse">
      <span className="sr-only">Loading…</span>
      <div className="mb-6 h-10 w-56 rounded-md bg-ink/10" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="h-48 rounded-lg border-3 border-ink/15 bg-surface lg:col-span-2" />
        <div className="h-48 rounded-lg border-3 border-ink/15 bg-surface" />
      </div>
      <div className="mt-6 h-64 rounded-lg border-3 border-ink/15 bg-surface" />
    </div>
  );
}
