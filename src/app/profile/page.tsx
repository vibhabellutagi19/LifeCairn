import { eq } from "drizzle-orm";
import { db } from "@/db";
import { telegramLinks, userSettings } from "@/db/schema";
import { PageHeader } from "@/components/ui";
import { TelegramLink } from "@/components/TelegramLink";
import { NightlyRecapSettings } from "@/components/NightlyRecapSettings";
import { DEFAULT_TIME_ZONE } from "@/lib/localTime";
import { NicknameForm } from "@/components/NicknameForm";
import { ModuleToggles } from "@/components/ModuleToggles";
import { requireUserId } from "@/lib/auth";
import { getDisabledModules } from "@/lib/moduleSettings";
import { MODULES } from "@/lib/modules";
import { getNickname } from "@/lib/profile";

export const dynamic = "force-dynamic";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ off?: string }>;
}) {
  const userId = await requireUserId();
  const [nickname, disabledModules, { off }, telegram, settings] = await Promise.all([
    getNickname(userId),
    getDisabledModules(userId),
    searchParams,
    db.query.telegramLinks.findFirst({ where: eq(telegramLinks.userId, userId) }),
    db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) }),
  ]);
  const offModule = MODULES.find((m) => m.key === off && disabledModules.includes(m.key));

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageHeader title="Profile" subtitle="Your name, email and sign-in live under your avatar in the sidebar." />
      {offModule ? (
        <p className="brut-border rounded-md bg-yellow/40 p-3 text-sm font-bold">
          {offModule.label} is switched off. Turn it on below to use it.
        </p>
      ) : null}
      <NicknameForm nickname={nickname} variant="profile" />
      <ModuleToggles disabledModules={disabledModules} />
      <NightlyRecapSettings
        time={settings?.nightlyTime ?? null}
        timeZone={settings?.timeZone ?? DEFAULT_TIME_ZONE}
        linked={Boolean(telegram)}
      />
      <TelegramLink
        linkedAs={telegram ? (telegram.telegramUsername ?? "") : null}
        configured={Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_USERNAME)}
      />
    </div>
  );
}
