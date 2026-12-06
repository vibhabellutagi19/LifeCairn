"use client";

import { useState, useTransition } from "react";
import { Button, Card, Select } from "@/components/ui";
import { CardHeader } from "@/components/FinanceHeadings";
import { sendNightlyPreview, setNightlyRecap } from "@/lib/actions/settings";

// Every 15 minutes from 19:00 to 23:45 (the cron job runs every 15 minutes).
const TIMES = Array.from({ length: 20 }, (_, i) => {
  const minutes = 19 * 60 + i * 15;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});
const ZONES = ["Europe/Berlin", "Asia/Kolkata", "Europe/London", "America/New_York", "UTC"];

/** Profile: the bedtime recap on Telegram (on/off, time, time zone) and a preview. */
export function NightlyRecapSettings({
  time,
  timeZone,
  linked,
}: {
  time: string | null;
  timeZone: string;
  linked: boolean;
}) {
  const [enabled, setEnabled] = useState(time !== null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const zones = ZONES.includes(timeZone) ? ZONES : [timeZone, ...ZONES];

  return (
    <Card>
      <CardHeader
        title="Nightly recap"
        description="Before bed on Telegram: what you did today, how your main goals stand this week, and what's on tomorrow. Reply to it to add tasks for tomorrow."
      />
      <form
        className="mt-4 space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          startTransition(async () => {
            const result = await setNightlyRecap(formData);
            setMessage(result.ok ? (enabled ? "✓ Saved. See you tonight." : "✓ Turned off.") : result.error);
          });
        }}
      >
        <label className="flex items-center gap-2 text-sm font-bold">
          <input
            type="checkbox"
            name="enabled"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
            className="h-5 w-5 accent-[var(--orange)]"
          />
          Send me a recap every night
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-bold uppercase tracking-wide text-muted">
            At
            <Select name="time" defaultValue={time ?? "21:30"} disabled={!enabled} className="mt-1">
              {TIMES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </label>
          <label className="text-xs font-bold uppercase tracking-wide text-muted">
            Time zone
            <Select name="timeZone" defaultValue={timeZone} className="mt-1">
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z.replace("_", " ")}
                </option>
              ))}
            </Select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? "Saving…" : "Save"}
          </Button>
          <Button
            type="button"
            disabled={isPending || !linked}
            onClick={() =>
              startTransition(async () => {
                const result = await sendNightlyPreview();
                setMessage(result.ok ? "✓ Sent. Check Telegram." : result.error);
              })
            }
          >
            Send one now
          </Button>
          {message ? (
            <p role="status" className="text-sm font-bold">
              {message}
            </p>
          ) : null}
        </div>
        {!linked ? <p className="text-xs font-semibold text-muted">Link Telegram below to receive it.</p> : null}
      </form>
    </Card>
  );
}
