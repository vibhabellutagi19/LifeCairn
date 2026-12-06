import { eq } from "drizzle-orm";
import { db } from "@/db";
import { telegramLinks, userSettings } from "@/db/schema";
import { validCronSecret } from "@/lib/cronAuth";
import { DEFAULT_TIME_ZONE, isClockTime, localNow, minutesOf } from "@/lib/localTime";
import { sendMessage } from "@/lib/telegram/api";
import { buildNightlyRecap } from "@/lib/telegram/nightly";

// Bedtime recap on Telegram, at each person's chosen local time (Profile).
// Called every 15 minutes by a cron job on the server (see DEPLOY.md), public
// in src/proxy.ts and authenticated by the CRON_SECRET header instead of Clerk.
// A recap goes out once a night: within an hour after the chosen time.

export const dynamic = "force-dynamic";

const WINDOW_MINUTES = 60;

export async function POST(request: Request) {
  if (!validCronSecret(request)) {
    return new Response("Forbidden", { status: 403 });
  }
  const rows = await db
    .select({
      chatId: telegramLinks.chatId,
      userId: telegramLinks.userId,
      nightlyTime: userSettings.nightlyTime,
      timeZone: userSettings.timeZone,
      sentOn: userSettings.nightlySentOn,
    })
    .from(telegramLinks)
    .innerJoin(userSettings, eq(userSettings.userId, telegramLinks.userId));

  let sent = 0;
  for (const row of rows) {
    if (!row.nightlyTime || !isClockTime(row.nightlyTime)) continue;
    const now = localNow(row.timeZone ?? DEFAULT_TIME_ZONE);
    if (row.sentOn === now.date) continue;
    const late = minutesOf(now.time) - minutesOf(row.nightlyTime);
    if (late < 0 || late >= WINDOW_MINUTES) continue;
    // Mark first, so a slow send and the next run never send it twice.
    await db.update(userSettings).set({ nightlySentOn: now.date }).where(eq(userSettings.userId, row.userId));
    await sendMessage(row.chatId, await buildNightlyRecap(row.userId, now.date));
    sent++;
  }
  return Response.json({ sent });
}
