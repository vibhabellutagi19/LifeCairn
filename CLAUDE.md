# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

```bash
npm run docker:up         # start local Postgres (docker-compose.yml); docker:down to stop
npm run db:generate       # after editing src/db/schema.ts: write a migration into drizzle/ (commit it)
npm run db:migrate        # apply pending migrations (the EC2 tools image runs this)
npm run db:baseline       # one-off for a pre-migrations DB: mark 0000_baseline applied (verifies first)
npm run db:seed           # roadmaps/accounts (needs SEED_USER_ID; skips if data exists)
npm run db:seed-projects  # Move & NimmaVasti projects/releases/tasks (needs SEED_USER_ID; skips if data exists)
npm run db:claim -- user_xxx  # one-off: assign pre-auth rows (user_id = 'legacy') to a Clerk user
npm run db:studio         # Drizzle Studio GUI
npm run dev               # next dev on port 6001 (not 3000)
npm run build / npm run lint
```

There is no test suite. `DATABASE_URL` comes from `.env` (see `.env.example`); `drizzle.config.ts` and the seed scripts load it via dotenv.

## Architecture

A local-first personal tracker (roadmaps, projects/releases/tasks, habits, finance, review) for a small, invite-only set of people (each with their own separate data). Next.js App Router + Clerk auth + Drizzle ORM + Postgres (`pg` Pool) + Tailwind v4. Path alias `@/` → `src/`. See README.md for the feature list.

- **Auth & data isolation**: Clerk (`@clerk/nextjs`). `src/proxy.ts` protects every route except `/sign-in` and `/sign-up`; sign-ups are restricted to invitations in the Clerk dashboard. Every table has a `user_id` (Clerk id) column. Every query and server action must call `requireUserId()` (`src/lib/auth.ts`) and filter by it (`and(eq(t.id, id), eq(t.userId, userId))`), set it on inserts, and use `ownsRow()` (`src/lib/ownership.ts`) to check a parent/linked row (roadmap, project, release, habit...) belongs to the user before linking to it. Per-user uniqueness (finance month, settings...) is `unique(userId, ...)`.
- **Modules & circles**: each user can switch modules off (`src/lib/modules.ts`, `user_settings`); every module page starts with `requireModule("key")` (`src/lib/moduleSettings.ts`) instead of `requireUserId()`. Circles (`circles`, `circle_members`, `circle_modules`, `circle_invites`) are the one exception to the per-row `user_id` rule: access goes through `circle_members` (roles `head`/`co_head`/`member`, helpers in `src/lib/circleAccess.ts`), and invitations are matched by email, sent through Clerk invitations for new users. Sharing is opt-in per item by its owner and withdrawn when they leave: habits via `habit_shares` (+ `habit_reactions`), finance via `finance_shares` (totals or account balances, never entries). Always read shared data through `src/lib/circleHabits.ts` / `circleFinance.ts`, which check the owner is still a member, and check the circle shares the module with `circleSharesModule`.
- **Data flow**: pages in `src/app/**/page.tsx` are async server components that query `db` directly (Drizzle, from `@/db`, scoped by user) and are marked `export const dynamic = "force-dynamic"`. There is no API layer, with three exceptions: `src/app/api/telegram/route.ts`, the Telegram bot webhook (public in `proxy.ts`, authenticated by the `TELEGRAM_WEBHOOK_SECRET` header); `src/app/api/cron/*`, called by a server cron job (public in `proxy.ts`, authenticated by the `CRON_SECRET` header); and the CSV downloads in `src/app/finance/export/*` (signed-in, scoped by user like pages). Bot logic lives in `src/lib/telegram/`; each chat maps to one user via `telegram_links`, and its writes follow the same `user_id` scoping and `revalidatePath` lists as the server actions — keep them in sync when those change.
- **Mutations**: all writes are server actions in `src/lib/actions/*.ts` (`"use server"`, one file per domain), taking `FormData` or plain args, then calling `revalidatePath`. Many actions define a local `revalidateAll()` listing every page that displays the affected data (e.g. tasks revalidate `/` and `/year-board`) — when adding a mutation or a new view of existing data, update those lists or pages will go stale.
- **Schema**: everything lives in `src/db/schema.ts`. Dates are stored as ISO `yyyy-MM-dd` strings (helpers in `src/lib/dates.ts`, built on date-fns), money is shown in INR. Finance entries always store INR in `amount` (every total sums that column); an entry logged in EUR also keeps `currency = 'EUR'` and the euro figure in `original_amount`, converted once at the user's saved `user_settings.eur_to_inr` via `src/lib/entryMoney.ts`. Savings accounts keep their own `currency` (INR/EUR) and are folded into INR totals with the same rate. Regulars (`finance_recurring`) store `amount` in their own `currency` and are converted when added to a month. The ₹/€ switch (`user_settings.display_currency`, `CurrencySwitch`) picks the currency money is shown and typed in everywhere (pages, Telegram): load it with `moneyView()` (`src/lib/moneyView.ts`) and convert as figures are loaded — `entryShown`/`entryShownSql` for entries (a EUR entry keeps its euro figure), `fromINR`/`toINR` for budgets, targets and other INR figures — rather than formatting with `formatINR`.
- **Migrations**: every schema change ships with a migration generated by `npm run db:generate` into `drizzle/` (SQL + `meta/` snapshots, all committed). Never edit a migration that has been applied anywhere; add a new one. `drizzle-kit generate` asks about renames interactively when a column is dropped and another added, so do renames in a terminal.
- **Derived, not stored**: habit streaks and scores are computed live from check-in logs (`src/lib/habitStats.ts`); Focus Next ranking is computed in `src/lib/focusNext.ts`. Don't add stored columns for these.
- **Projects hierarchy**: roadmap (optional "Goal") → project → release → project_task (`projectTasks`; distinct from the daily `tasks` table). Project tasks appear on the Dashboard's Today's Tasks when today falls in their start/due window.
- **Main goals & the planner**:
  - **Main goals:** roadmaps with `main = true`, a start/end date and an `area`; at most 3 may overlap (`saveMainGoal`). The habits that drive a goal link to it through `habits.roadmapId`, with a weekly minimum in `habits.daysPerWeek`. Load them with `src/lib/mainGoals.ts`.
  - **Where things show:** the Year board (`/year-board`) shows goal bars and the week wall. Each week opens the planner (`/year-board/week/[monday]`): daily `tasks`, project tasks on their due day, events (`year_plans`) and habit ticks.
  - **Unplanned:** a daily task with `date = null`.
  - **The planner's one box:** parsed by `parsePlanLine` (`src/lib/telegram/parse.ts`). It shares `#tag` resolution (`resolveTag`) with Telegram's `/add`.
- **Task URLs**: `/projects/:id/tasks/[...taskRef]` is a catch-all because the ref is the task's feature branch name (may contain `/`, e.g. `feature/foo`) or its numeric id; use `src/lib/taskRef.ts` (`taskRefFor`/`parseTaskRef`) to build and resolve these.
- **UI**: shared neo-brutalist primitives (`Card`, `Button`, `Badge`, `Input`, `PageHeader`, …) are in `src/components/ui.tsx`; reuse them rather than styling ad hoc. Interactive pieces are client components in `src/components/`.
- **Next.js 16**: dynamic route `params` is a `Promise` and must be awaited. Check `node_modules/next/dist/docs/` before using unfamiliar APIs (see AGENTS.md).
