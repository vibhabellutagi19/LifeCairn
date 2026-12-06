import Link from "next/link";
import { Card } from "@/components/ui";

// Unknown URLs, and pages that call notFound() (a project or roadmap that isn't yours or no longer exists).
export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl pt-6 md:pt-16">
      <Card className="border-t-[8px] border-t-yellow">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted">404</p>
        <h1 className="mt-1 font-display text-3xl font-bold">Nothing lives here.</h1>
        <p className="mt-2 text-sm font-semibold text-muted">
          The page may have moved, or the item was deleted.
        </p>
        <Link
          href="/"
          className="brut-border brut-shadow-sm brut-press mt-5 inline-flex min-h-11 items-center justify-center rounded-md bg-orange px-4 py-2 text-sm font-bold uppercase tracking-wide text-white sm:min-h-0"
        >
          Back to dashboard
        </Link>
      </Card>
    </div>
  );
}
