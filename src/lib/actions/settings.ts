"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { telegramLinks, userSettings } from "@/db/schema";
import { requireUserId } from "@/lib/auth";
import { getDisabledModules } from "@/lib/moduleSettings";
import { isModuleKey } from "@/lib/modules";
import { DEFAULT_TIME_ZONE, isClockTime, isTimeZone, localNow } from "@/lib/localTime";
import { sendMessage } from "@/lib/telegram/api";
import { buildNightlyRecap } from "@/lib/telegram/nightly";
import type { ActionResult } from "@/lib/actions/finance";

export async function setModuleEnabled(key: string, enabled: boolean) {
  const userId = await requireUserId();
  if (!isModuleKey(key)) return;

  const disabled = new Set(await getDisabledModules(userId));
  if (enabled) disabled.delete(key);
  else disabled.add(key);
  const disabledModules = [...disabled];

  await db
    .insert(userSettings)
    .values({ userId, disabledModules })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { disabledModules, updatedAt: new Date() },
    });

  // The sidebar lives in the root layout, so refresh every page.
  revalidatePath("/", "layout");
}

/** The nightly Telegram recap: a local "HH:mm" and time zone, or off. */
export async function setNightlyRecap(formData: FormData): Promise<ActionResult> {
  const userId = await requireUserId();
  const enabled = formData.get("enabled") === "on";
  const time = String(formData.get("time") || "");
  const timeZone = String(formData.get("timeZone") || DEFAULT_TIME_ZONE);
  if (enabled && !isClockTime(time)) return { ok: false, error: "Pick a time." };
  if (!isTimeZone(timeZone)) return { ok: false, error: "Unknown time zone." };
  const values = { nightlyTime: enabled ? time : null, timeZone };
  await db
    .insert(userSettings)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: userSettings.userId, set: { ...values, updatedAt: new Date() } });
  revalidatePath("/profile");
  return { ok: true };
}

/** Sends tonight's recap right away, to see what it looks like. */
export async function sendNightlyPreview(): Promise<ActionResult> {
  const userId = await requireUserId();
  const link = await db.query.telegramLinks.findFirst({ where: eq(telegramLinks.userId, userId) });
  if (!link) return { ok: false, error: "Link Telegram first (below)." };
  const settings = await db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) });
  const { date } = localNow(settings?.timeZone ?? DEFAULT_TIME_ZONE);
  await sendMessage(link.chatId, await buildNightlyRecap(userId, date));
  return { ok: true };
}
